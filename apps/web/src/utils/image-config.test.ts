import { describe, expect, it } from "vitest";

import { getImagesConfig } from "./image-config";

describe("getImagesConfig", () => {
  it("blocks private IP addresses by default", () => {
    expect(getImagesConfig(undefined).dangerouslyAllowLocalIP).toBe(false);
  });

  it("allows private IP addresses when IMAGE_ALLOW_PRIVATE_IPS is true", () => {
    expect(getImagesConfig("true").dangerouslyAllowLocalIP).toBe(true);
  });

  it("ignores other values", () => {
    expect(getImagesConfig("false").dangerouslyAllowLocalIP).toBe(false);
  });

  it("keeps the existing remote patterns", () => {
    expect(getImagesConfig(undefined).remotePatterns).toEqual([
      { protocol: "https", hostname: "**" },
      { protocol: "http", hostname: "localhost" },
    ]);
  });
});
