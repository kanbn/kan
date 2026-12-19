# syntax=docker/dockerfile:1.7

ARG NODE_VERSION=24
ARG DISTROLESS_NODE_IMAGE=gcr.io/distroless/nodejs${NODE_VERSION}-debian13

# ============================================
# Stage 1: Alpine base with pnpm and turbo
# ============================================
# Pinned to $BUILDPLATFORM so the JS toolchain never runs under QEMU. Every
# web build stage derived from `alpine` is therefore native. The API build
# installs Sharp for the target platform. See .github/docker-build-performance.md.
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION}-alpine AS alpine

# Absolute path: BuildKit does not expand `~` in cache mount targets, so the
# store dir and the mount target must both be literal for the mount to work.
ENV PNPM_STORE=/pnpm/store

RUN apk update && \
    apk add --no-cache libc6-compat && \
    rm -rf /var/cache/apk/* /tmp/* || true && \
    corepack enable && \
    corepack prepare pnpm@9.14.2 --activate && \
    npm install turbo@2.3.1 --global && \
    pnpm config set store-dir "$PNPM_STORE"

# ============================================
# Stage 2: Prune the monorepo
# ============================================
# Scoped to web alone: apps/api gets its own prune/deps pair below so its
# image doesn't carry web's node_modules (Next.js, Tiptap, Stripe UI, etc).
FROM alpine AS pruner

WORKDIR /app
COPY . .

RUN turbo prune --scope=@kan/web --scope=@kan/db --docker

# ============================================
# Stage 2b: Prune the monorepo for the api image
# ============================================
FROM alpine AS pruner-api

WORKDIR /app
COPY . .

RUN turbo prune --scope=@kan/api --scope=@kan/db --docker

# ============================================
# Stage 3: Install dependencies
# ============================================
FROM alpine AS deps
WORKDIR /app

COPY --from=pruner /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
COPY --from=pruner /app/out/pnpm-workspace.yaml ./pnpm-workspace.yaml
COPY --from=pruner /app/out/json/ .

ENV CI=true
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store,sharing=locked \
    pnpm install --frozen-lockfile

# ============================================
# Stage 3b: Install dependencies for the api build
# ============================================
# Sharp requires binaries for the target architecture and the glibc runtime.
FROM node:${NODE_VERSION}-bookworm-slim AS deps-api
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.14.2 --activate
ENV PNPM_STORE=/pnpm/store
RUN pnpm config set store-dir "$PNPM_STORE"

COPY --from=pruner-api /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
COPY --from=pruner-api /app/out/pnpm-workspace.yaml ./pnpm-workspace.yaml
COPY --from=pruner-api /app/out/json/ .

ENV CI=true
RUN --mount=type=cache,id=pnpm-store-api,target=/pnpm/store,sharing=locked \
    pnpm install --frozen-lockfile

# ============================================
# Stage 3c: Bundle the API and package Sharp
# ============================================
# Use the same target platform as the frozen Sharp install.
FROM deps-api AS builder-api

COPY --from=pruner-api /app/out/full/ .

RUN cd apps/api && node build.mjs

# ============================================
# Stage 4: Build the web application
# ============================================
FROM alpine AS builder
# Empty default: an unstamped build hides the version row rather than linking
# to a release tag that does not exist.
ARG APP_VERSION=""

WORKDIR /app

COPY --from=deps /app/ ./
COPY --from=pruner /app/out/full/ .

# Force standalone output for production Docker image
ENV NEXT_PUBLIC_USE_STANDALONE_OUTPUT=true
ENV CI=true

# Optional: with the posthog_api_key secret, the build uploads source maps to
# PostHog. A secret mount keeps the key out of the image and its layers.
ARG POSTHOG_PROJECT_ID=""
ARG POSTHOG_HOST=""

RUN --mount=type=cache,id=next-cache,target=/app/apps/web/.next/cache,sharing=locked \
    --mount=type=cache,id=turbo-cache,target=/app/.turbo,sharing=locked \
    --mount=type=secret,id=posthog_api_key,required=false \
    POSTHOG_PERSONAL_API_KEY="$(cat /run/secrets/posthog_api_key 2>/dev/null)" \
    POSTHOG_PROJECT_ID="$POSTHOG_PROJECT_ID" POSTHOG_HOST="$POSTHOG_HOST" \
    NEXT_PUBLIC_APP_VERSION="$APP_VERSION" pnpm build --filter=@kan/web

# ============================================
# Stage 5: Migration image (run-once container)
# ============================================
# Deliberately not pinned to $BUILDPLATFORM: drizzle-kit pulls esbuild, which
# resolves a prebuilt binary per platform. Cross-compiling would put
# @esbuild/linux-x64 in the arm64 image.
FROM node:${NODE_VERSION}-alpine AS migrate
WORKDIR /db

COPY packages/db/drizzle.config.ts ./drizzle.config.ts
COPY packages/db/migrations/ ./migrations/

RUN --mount=type=cache,id=npm-cache,target=/root/.npm,sharing=locked \
    npm init -y && \
    npm install drizzle-kit drizzle-orm pg --save-exact && \
    # Strip unnecessary files from node_modules
    find node_modules -type f \( \
      -name '*.d.ts' -o \
      -name '*.d.mts' -o \
      -name '*.d.cts' -o \
      -name '*.map' -o \
      -name '*.md' -o \
      -name '*.txt' -o \
      -name 'LICENSE*' -o \
      -name 'CHANGELOG*' -o \
      -name 'README*' -o \
      -name '.eslint*' -o \
      -name '.prettier*' -o \
      -name 'tsconfig*.json' \
    \) -delete && \
    find node_modules -type d -empty -delete && \
    rm -rf /tmp/*

CMD ["npx", "drizzle-kit", "migrate"]

# ============================================
# Stage 6: Production web image (distroless)
# ============================================
FROM ${DISTROLESS_NODE_IMAGE} AS web
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Copy the standalone Next.js server
COPY --chown=1000:1000 --from=builder /app/apps/web/.next/standalone/ ./
# Copy static assets and public files
COPY --chown=1000:1000 --from=builder /app/apps/web/.next/static/ ./apps/web/.next/static/
COPY --chown=1000:1000 --from=builder /app/apps/web/public/ ./apps/web/public/

# Copy bootstrap script for runtime env var injection
COPY --chown=1000:1000 apps/web/bootstrap.cjs ./bootstrap.cjs
# Copy the migrate stage so bootstrap.cjs can run migrations (RUN_MIGRATIONS=true)
COPY --chown=1000:1000 --from=migrate /db/ ./migrate/

USER 1000:1000

EXPOSE 3000
CMD ["bootstrap.cjs"]

# ============================================
# Stage 7: Production api image (distroless)
# ============================================
FROM ${DISTROLESS_NODE_IMAGE} AS api
WORKDIR /app

ENV NODE_ENV=production
ENV API_PORT=4000

COPY --chown=1000:1000 --from=builder-api /app/apps/api/dist/ ./
# For RUN_MIGRATIONS=true, which the API runs at startup.
COPY --chown=1000:1000 packages/db/migrations/ ./migrations/
ENV KAN_MIGRATIONS_FOLDER=/app/migrations

USER 1000:1000

EXPOSE 4000
# Source maps double the API's memory; set NODE_OPTIONS=--enable-source-maps to debug.
CMD ["main.mjs"]

# ============================================
# Stage 8: All-in-one image (web and api in one container)
# ============================================
# Published as ghcr.io/kanbn/kan so single-container installs keep working:
# bootstrap.cjs starts the API itself when KAN_API_URL is unset.
FROM web AS aio

ENV KAN_EMBEDDED_API=/app/api/main.mjs
# Copied in by the web stage for RUN_MIGRATIONS=true.
ENV KAN_MIGRATIONS_FOLDER=/app/migrate/migrations

COPY --chown=1000:1000 --from=builder-api /app/apps/api/dist/ ./api/
