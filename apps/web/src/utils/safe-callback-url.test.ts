import { describe, expect, it } from "vitest";

import { getSafeCallbackUrl } from "./safe-callback-url";

describe("getSafeCallbackUrl", () => {
  it("keeps a same-site path with its query", () => {
    expect(getSafeCallbackUrl("/boards/abc123?view=list")).toBe(
      "/boards/abc123?view=list",
    );
  });

  it("falls back when there is no callback", () => {
    expect(getSafeCallbackUrl(undefined)).toBe("/boards");
    expect(getSafeCallbackUrl(null)).toBe("/boards");
    expect(getSafeCallbackUrl("")).toBe("/boards");
  });

  it("rejects absolute and protocol-relative URLs", () => {
    expect(getSafeCallbackUrl("https://evil.example/boards")).toBe("/boards");
    expect(getSafeCallbackUrl("//evil.example/boards")).toBe("/boards");
  });

  it("rejects a backslash that browsers treat as a slash", () => {
    expect(getSafeCallbackUrl("/\\evil.example")).toBe("/boards");
  });

  it("rejects script URLs", () => {
    expect(getSafeCallbackUrl("javascript:alert(1)")).toBe("/boards");
  });
});
