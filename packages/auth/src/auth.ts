import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

import type { dbClient } from "@kan/db/client";
import * as schema from "@kan/db/schema";
import { sendEmail } from "@kan/email";
import { env } from "@kan/shared/env";

import { createDatabaseHooks, createMiddlewareHooks } from "./hooks";
import { createPlugins } from "./plugins";
import { configuredProviders, isOidcAccountLinkingEnabled } from "./providers";

export const initAuth = (db: dbClient) => {
  const baseURL = env("NEXT_PUBLIC_BASE_URL") || process.env.BETTER_AUTH_URL;
  const trustedOrigins =
    process.env.BETTER_AUTH_TRUSTED_ORIGINS?.split(",").filter(Boolean) ?? [];
  const ipHeader = process.env.RATE_LIMIT_IP_HEADER?.toLowerCase();

  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL,
    trustedOrigins: [
      ...(baseURL ? [baseURL] : []),
      ...trustedOrigins,
      "kan://",
    ],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        ...schema,
        user: schema.users,
      },
    }),
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24 * 2,
      freshAge: 0,
    },
    ...(process.env.DISABLE_RATE_LIMIT === "true"
      ? { rateLimit: { enabled: false } }
      : {}),
    emailAndPassword: {
      enabled: env("NEXT_PUBLIC_ALLOW_CREDENTIALS")?.toLowerCase() === "true",
      // Sign-up restriction is handled by the user.create.before database
      // hook which checks for pending invitations, allowing invited users
      // to register even when public sign-up is disabled.
      disableSignUp: false,
      sendResetPassword: async (data) => {
        await sendEmail(data.user.email, "Reset Password", "RESET_PASSWORD", {
          resetPasswordUrl: data.url.replace(
            "/api/auth/reset-password/",
            "/reset-password/",
          ),
        });
      },
    },
    socialProviders: configuredProviders,
    ...(isOidcAccountLinkingEnabled()
      ? { account: { accountLinking: { trustedProviders: ["oidc"] } } }
      : {}),
    user: {
      deleteUser: {
        enabled: true,
      },
      additionalFields: {
        stripeCustomerId: {
          type: "string",
          required: false,
          defaultValue: null,
          input: false,
        },
      },
    },
    plugins: createPlugins(db),
    databaseHooks: createDatabaseHooks(db),
    hooks: createMiddlewareHooks(db),
    advanced: {
      cookiePrefix: process.env.BETTER_AUTH_COOKIE_PREFIX ?? "kan",
      ...(process.env.BETTER_AUTH_COOKIE_DOMAIN
        ? {
            crossSubDomainCookies: {
              enabled: true,
              domain: process.env.BETTER_AUTH_COOKIE_DOMAIN,
            },
            defaultCookieAttributes: {
              sameSite: "lax" as const,
              secure: true,
            },
          }
        : {}),
      ...(ipHeader ? { ipAddress: { ipAddressHeaders: [ipHeader] } } : {}),
      database: {
        generateId: false,
      },
    },
  });
};
