import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { account, users } from "@kan/db/schema";

import type { TestDbClient } from "../../server/integration-tests/test-db";
import type { initAuth as InitAuth } from "./auth";
import { createTestDb } from "../../server/integration-tests/test-db";

const BASE_URL = "http://localhost:3000";
const ISSUER = "https://new-idp.example.com";
const EMAIL = "test@example.com";
const DASHBOARD_URL = `${BASE_URL}/boards`;

// What the new OIDC provider says about the user; each test sets it.
let oidcEmailVerified: boolean | undefined;

const fakeProviders = (input: string | URL | Request) => {
  const url = input instanceof Request ? input.url : String(input);
  switch (url) {
    case `${ISSUER}/.well-known/openid-configuration`:
      return Promise.resolve(
        Response.json({
          issuer: ISSUER,
          authorization_endpoint: `${ISSUER}/authorize`,
          token_endpoint: `${ISSUER}/token`,
          userinfo_endpoint: `${ISSUER}/userinfo`,
          id_token_signing_alg_values_supported: ["RS256"],
        }),
      );
    case `${ISSUER}/token`:
    case "https://github.com/login/oauth/access_token":
      return Promise.resolve(
        Response.json({ access_token: "token", token_type: "bearer" }),
      );
    case `${ISSUER}/userinfo`:
      return Promise.resolve(
        Response.json({
          sub: "new-sub",
          email: EMAIL,
          name: "Test User",
          email_verified: oidcEmailVerified,
        }),
      );
    case "https://api.github.com/user":
      return Promise.resolve(
        Response.json({ id: 42, login: "test", name: "Test", email: EMAIL }),
      );
    case "https://api.github.com/user/emails":
      return Promise.resolve(
        Response.json([{ email: EMAIL, primary: true, verified: true }]),
      );
    default:
      return Promise.reject(new Error(`Unexpected request to ${url}`));
  }
};

describe("signing in after the OIDC provider changes", () => {
  let db: TestDbClient;
  let initAuth: typeof InitAuth;

  beforeAll(async () => {
    // Social providers are read from the environment on import.
    vi.stubEnv("GITHUB_CLIENT_ID", "github-client");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "github-secret");
    ({ initAuth } = await import("./auth"));
    db = await createTestDb();
  }, 60_000);

  beforeEach(async () => {
    vi.stubGlobal("fetch", vi.fn(fakeProviders));
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", BASE_URL);
    vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-that-is-32-characters-long");
    vi.stubEnv("OIDC_CLIENT_ID", "client");
    vi.stubEnv("OIDC_CLIENT_SECRET", "secret");
    vi.stubEnv(
      "OIDC_DISCOVERY_URL",
      `${ISSUER}/.well-known/openid-configuration`,
    );
    vi.stubEnv("OIDC_ALLOW_ACCOUNT_LINKING", undefined);
    oidcEmailVerified = undefined;
    await db.delete(users);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const createReturningUser = async (emailVerified: boolean) => {
    const id = crypto.randomUUID();
    const now = new Date();
    await db.insert(users).values({
      id,
      name: "Test User",
      email: EMAIL,
      emailVerified,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(account).values({
      accountId: "old-sub",
      providerId: "oidc",
      userId: id,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  };

  /** Goes through the redirect flow and returns where the user ends up. */
  const signIn = async (provider: "oidc" | "github") => {
    const auth = initAuth(db);
    const cookieHeader = (res: Response) =>
      res.headers
        .getSetCookie()
        .map((cookie) => cookie.split(";")[0])
        .join("; ");

    const start = await auth.handler(
      new Request(`${BASE_URL}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE_URL },
        body: JSON.stringify({ provider, callbackURL: DASHBOARD_URL }),
      }),
    );
    const { url } = (await start.json()) as { url: string };
    const state = new URL(url).searchParams.get("state") ?? "";

    const callback = await auth.handler(
      new Request(
        `${BASE_URL}/api/auth/callback/${provider}?code=code&state=${state}`,
        { headers: { cookie: cookieHeader(start) } },
      ),
    );
    const session = await auth.api.getSession({
      headers: new Headers({ cookie: cookieHeader(callback) }),
    });
    return {
      location: callback.headers.get("location"),
      userId: session?.user.id,
    };
  };

  const linkedAccounts = async () =>
    (await db.select().from(account))
      .map((row) => `${row.userId}:${row.providerId}:${row.accountId}`)
      .sort();

  const expectRefused = async (
    result: Awaited<ReturnType<typeof signIn>>,
    userId: string,
  ) => {
    expect(result.location).toContain("error=account_not_linked");
    expect(result.userId).toBeUndefined();
    expect(await linkedAccounts()).toEqual([`${userId}:oidc:old-sub`]);
  };

  it.each([
    { setting: undefined, localVerified: true, providerVerified: undefined },
    { setting: undefined, localVerified: false, providerVerified: true },
    { setting: "", localVerified: false, providerVerified: undefined },
    { setting: "false", localVerified: false, providerVerified: undefined },
  ])(
    "refuses the new account when the setting is $setting (local verified: $localVerified, provider verified: $providerVerified)",
    async ({ setting, localVerified, providerVerified }) => {
      vi.stubEnv("OIDC_ALLOW_ACCOUNT_LINKING", setting);
      oidcEmailVerified = providerVerified;
      const userId = await createReturningUser(localVerified);

      await expectRefused(await signIn("oidc"), userId);
    },
  );

  it.each([
    { localVerified: true, providerVerified: undefined },
    { localVerified: true, providerVerified: false },
    { localVerified: false, providerVerified: true },
    { localVerified: false, providerVerified: undefined },
  ])(
    "signs in to the existing user when the setting is on (local verified: $localVerified, provider verified: $providerVerified)",
    async ({ localVerified, providerVerified }) => {
      vi.stubEnv("OIDC_ALLOW_ACCOUNT_LINKING", "true");
      oidcEmailVerified = providerVerified;
      const userId = await createReturningUser(localVerified);

      expect(await signIn("oidc")).toEqual({
        location: DASHBOARD_URL,
        userId,
      });
      expect(await linkedAccounts()).toEqual([
        `${userId}:oidc:new-sub`,
        `${userId}:oidc:old-sub`,
      ]);

      // The link also has to hold once the setting is turned off again.
      vi.stubEnv("OIDC_ALLOW_ACCOUNT_LINKING", undefined);
      expect((await signIn("oidc")).userId).toBe(userId);
    },
  );

  it("still refuses other providers for an unverified user when the setting is on", async () => {
    vi.stubEnv("OIDC_ALLOW_ACCOUNT_LINKING", "true");
    const userId = await createReturningUser(false);

    await expectRefused(await signIn("github"), userId);
  });
});
