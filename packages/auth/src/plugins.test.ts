import { afterEach, describe, expect, it, vi } from "vitest";

import type { dbClient } from "@kan/db/client";

import {
  createPlugins,
  getApiKeyFromHeaders,
  getPasskeyRpName,
} from "./plugins";

describe("getApiKeyFromHeaders", () => {
  it("extracts the token from an uppercase Bearer scheme", () => {
    const headers = new Headers({ authorization: "Bearer kan_test_token" });
    expect(getApiKeyFromHeaders(headers)).toBe("kan_test_token");
  });

  it("extracts the token from a lowercase bearer scheme", () => {
    const headers = new Headers({ authorization: "bearer kan_test_token" });
    expect(getApiKeyFromHeaders(headers)).toBe("kan_test_token");
  });

  it("falls back to the x-api-key header when there's no Authorization header", () => {
    const headers = new Headers({ "x-api-key": "kan_test_token" });
    expect(getApiKeyFromHeaders(headers)).toBe("kan_test_token");
  });

  it("returns null when neither header is present", () => {
    const headers = new Headers();
    expect(getApiKeyFromHeaders(headers)).toBeNull();
  });

  it("returns null when headers is null or undefined", () => {
    expect(getApiKeyFromHeaders(null)).toBeNull();
    expect(getApiKeyFromHeaders(undefined)).toBeNull();
  });
});

describe("passkey plugin", () => {
  const db = {} as dbClient;
  const pluginIds = () => createPlugins(db).map((plugin) => plugin.id);

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is off by default", () => {
    vi.stubEnv("NEXT_PUBLIC_ALLOW_PASSKEYS", "");
    expect(pluginIds()).not.toContain("passkey");
  });

  it("is on when NEXT_PUBLIC_ALLOW_PASSKEYS is true", () => {
    vi.stubEnv("NEXT_PUBLIC_ALLOW_PASSKEYS", "TRUE");
    expect(pluginIds()).toContain("passkey");
  });

  it("stays off for any other value", () => {
    vi.stubEnv("NEXT_PUBLIC_ALLOW_PASSKEYS", "false");
    expect(pluginIds()).not.toContain("passkey");
  });
});

describe("getPasskeyRpName", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses Kan by default", () => {
    vi.stubEnv("NEXT_PUBLIC_WHITE_LABEL_HIDE_POWERED_BY", "");
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://kan.example.com");
    expect(getPasskeyRpName()).toBe("Kan");
  });

  it("uses the instance hostname when white-labelled", () => {
    vi.stubEnv("NEXT_PUBLIC_WHITE_LABEL_HIDE_POWERED_BY", "true");
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://boards.example.com");
    expect(getPasskeyRpName()).toBe("boards.example.com");
  });

  it("falls back to Kan when the base URL is missing or invalid", () => {
    vi.stubEnv("NEXT_PUBLIC_WHITE_LABEL_HIDE_POWERED_BY", "true");
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "not a url");
    expect(getPasskeyRpName()).toBe("Kan");
  });
});
