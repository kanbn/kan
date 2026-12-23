import { describe, expect, it } from "vitest";

import { isApiUnavailable } from "./apiError";

// Shaped like the errors customFetch throws.
const apiError = (status: number, code: string) =>
  Object.assign(new Error("Request failed"), { status, code });

describe("isApiUnavailable", () => {
  it("is true for the 502 the API proxy answers with when it can't reach the API", () => {
    expect(isApiUnavailable(apiError(502, "api_unavailable"))).toBe(true);
  });

  it.each([
    [500, "request_failed"],
    [502, "request_failed"],
    [404, "not_found"],
    [403, "forbidden"],
  ])("is false for a %i response with the code %s", (status, code) => {
    expect(isApiUnavailable(apiError(status, code))).toBe(false);
  });

  it("is false for a request that got no response", () => {
    expect(isApiUnavailable(new TypeError("Failed to fetch"))).toBe(false);
  });

  it.each([null, undefined])(
    "is false when there is no error (%s)",
    (error) => {
      expect(isApiUnavailable(error)).toBe(false);
    },
  );
});
