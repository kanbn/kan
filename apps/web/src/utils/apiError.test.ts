import { describe, expect, it } from "vitest";

import { isApiServiceFailure } from "./apiError";

const apiError = (status: number) =>
  Object.assign(new Error("Request failed"), { status });

describe("isApiServiceFailure", () => {
  it.each([500, 502, 503])("is true for a %i response", (status) => {
    expect(isApiServiceFailure(apiError(status))).toBe(true);
  });

  it("is true for an error with no status, when no response came back", () => {
    expect(isApiServiceFailure(new TypeError("Failed to fetch"))).toBe(true);
  });

  it.each([400, 401, 403, 404])("is false for a %i response", (status) => {
    expect(isApiServiceFailure(apiError(status))).toBe(false);
  });

  it.each([null, undefined])(
    "is false when there is no error (%s)",
    (error) => {
      expect(isApiServiceFailure(error)).toBe(false);
    },
  );
});
