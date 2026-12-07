import { writeFileSync } from "node:fs";
import { withPostHogConfig } from "@posthog/nextjs-config";
import { createJiti } from "jiti";

// Import env files to validate at build time. Use jiti so we can load .ts files in here.
await createJiti(import.meta.url).import("./src/env");

// bootstrap.cjs rewrites this at container start in the Docker image
const publicEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => key.startsWith("NEXT_PUBLIC_")),
);
writeFileSync("public/__ENV.js", `self.__ENV = ${JSON.stringify(publicEnv)};`);

/** @type {import("next").NextConfig} */
const config = {
  devIndicators: false,
  output:
    process.env.NEXT_PUBLIC_USE_STANDALONE_OUTPUT === "true"
      ? "standalone"
      : undefined,
  reactStrictMode: true,

  /** Exclude build tools and dev-only packages from the standalone output */
  outputFileTracingExcludes: {
    "**/*": [
      "@esbuild/**",
      "esbuild/**",
      "typescript/**",
      "webpack/**",
      "uglify-js/**",
      "terser/**",
    ],
  },

  /** Enables hot reloading for local packages without a build step */
  transpilePackages: [
    "@kan/server",
    "@kan/api-client",
    "@kan/db",
    "@kan/shared",
    "@kan/auth",
  ],

  /** We already do linting and typechecking as separate tasks in CI */
  typescript: { ignoreBuildErrors: true },

  images: {
    remotePatterns: (() => {
      /** @type {Array<{protocol: "http" | "https", hostname: string}>} */
      const patterns = [
        { protocol: "https", hostname: "**" },
        {
          protocol: "http",
          hostname: "localhost",
        },
      ];

      return patterns;
    })(),
  },
  turbopack: {
    rules: {
      "*.svg": {
        loaders: ["@svgr/webpack"],
        as: "*.js",
      },
    },
  },
  serverExternalPackages: ["pino"],

  experimental: {
    // instrumentationHook: true,
    swcPlugins: [["@lingui/swc-plugin", {}]],
  },

  async rewrites() {
    return [
      {
        source: "/settings",
        destination: "/settings/account",
      },
      // The MCP server's address before it moved under /api/v1.
      {
        source: "/api/mcp",
        destination: "/api/v1/mcp",
      },
    ];
  },
};

// Only allow external images when OIDC is configured (for OIDC provider avatars)
if (
  process.env.OIDC_CLIENT_ID &&
  process.env.OIDC_CLIENT_SECRET &&
  process.env.OIDC_DISCOVERY_URL
) {
  config.images?.remotePatterns?.push({
    protocol: "https",
    hostname: "**",
  });
}

// Uploads source maps to PostHog so production stack traces are readable.
// Only builds given a key upload anything; self-hosted builds are unchanged.
const posthogApiKey = process.env.POSTHOG_PERSONAL_API_KEY;

export default posthogApiKey
  ? withPostHogConfig(config, {
      personalApiKey: posthogApiKey,
      projectId: process.env.POSTHOG_PROJECT_ID,
      host: process.env.POSTHOG_HOST,
      sourcemaps: {
        releaseVersion: process.env.NEXT_PUBLIC_APP_VERSION || undefined,
        deleteAfterUpload: true,
        // A failed upload shouldn't block a release.
        failOnError: false,
      },
    })
  : config;
