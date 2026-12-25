import { createAuthEndpoint } from "better-auth/api";
import { socialProviderList } from "better-auth/social-providers";

import { env } from "@kan/shared/env";

export const configuredProviders = socialProviderList.reduce<
  Record<
    string,
    {
      clientId: string;
      clientSecret: string;
      appBundleIdentifier?: string;
      tenantId?: string;
      requireSelectAccount?: boolean;
      clientKey?: string;
      issuer?: string;
      hostedDomain?: string;
      hd?: string;
    }
  >
>((acc, provider) => {
  const id = process.env[`${provider.toUpperCase()}_CLIENT_ID`];
  const secret = process.env[`${provider.toUpperCase()}_CLIENT_SECRET`];
  if (id && id.length > 0 && secret && secret.length > 0) {
    acc[provider] = { clientId: id, clientSecret: secret };
  }
  if (
    provider === "apple" &&
    Object.keys(acc).includes("apple") &&
    acc[provider]
  ) {
    const bundleId =
      process.env[`${provider.toUpperCase()}_APP_BUNDLE_IDENTIFIER`];
    if (bundleId && bundleId.length > 0) {
      acc[provider].appBundleIdentifier = bundleId;
    }
  }
  if (
    provider === "gitlab" &&
    Object.keys(acc).includes("gitlab") &&
    acc[provider]
  ) {
    const issuer = process.env[`${provider.toUpperCase()}_ISSUER`];
    if (issuer && issuer.length > 0) {
      acc[provider].issuer = issuer;
    }
  }
  if (
    provider === "microsoft" &&
    Object.keys(acc).includes("microsoft") &&
    acc[provider]
  ) {
    acc[provider].tenantId = "common";
    acc[provider].requireSelectAccount = true;
  }
  if (
    provider === "google" &&
    Object.keys(acc).includes("google") &&
    acc[provider]
  ) {
    const allowed = process.env.BETTER_AUTH_ALLOWED_DOMAINS?.split(",")
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);
    if (allowed && allowed.length > 0) {
      acc[provider].hostedDomain = allowed[0];
      acc[provider].hd = allowed[0];
    }
  }
  if (
    provider === "tiktok" &&
    Object.keys(acc).includes("tiktok") &&
    acc[provider]
  ) {
    const key = process.env[`${provider.toUpperCase()}_CLIENT_KEY`];
    if (key && key.length > 0) {
      acc[provider].clientKey = key;
    }
  }
  return acc;
}, {});

// Matches the web sign-in form: cloud always sends email.
export const isEmailSignInEnabled = () =>
  env("NEXT_PUBLIC_KAN_ENV") === "cloud" ||
  env("NEXT_PUBLIC_DISABLE_EMAIL")?.toLowerCase() !== "true";

// Opt-in: whoever controls an email at the OIDC provider can sign in as the
// existing user with that email.
export const isOidcAccountLinkingEnabled = () =>
  process.env.OIDC_ALLOW_ACCOUNT_LINKING?.toLowerCase() === "true";

export const socialProvidersPlugin = () => ({
  id: "social-providers-plugin",
  endpoints: {
    getSocialProviders: createAuthEndpoint(
      "/social-providers",
      {
        method: "GET",
      },
      async (ctx) => {
        const providers = ctx.context.socialProviders.map((p) =>
          p.id.toLowerCase(),
        );
        return ctx.json(providers);
      },
    ),
    // What a server offers, for clients that can't read its NEXT_PUBLIC_ env
    // (the mobile app). Social includes generic OIDC, registered as "oidc".
    getSignInMethods: createAuthEndpoint(
      "/sign-in-methods",
      {
        method: "GET",
      },
      async (ctx) => {
        return ctx.json({
          social: ctx.context.socialProviders.map((p) => p.id.toLowerCase()),
          credentials: ctx.context.options.emailAndPassword?.enabled === true,
          emailCode: isEmailSignInEnabled(),
          // Native clients only keep cookies with this prefix.
          cookiePrefix:
            ctx.context.options.advanced?.cookiePrefix ?? "better-auth",
        });
      },
    ),
  },
});
