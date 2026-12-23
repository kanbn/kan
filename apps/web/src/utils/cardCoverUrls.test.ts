import { describe, expect, it } from "vitest";

import {
  getCardCoverImageAttributes,
  getCardCoverUrlRetryDelay,
  getNextCardCoverUrlBatch,
} from "./cardCoverUrls";

describe("card cover URLs", () => {
  it("keeps visible unresolved covers in order", () => {
    expect(
      getNextCardCoverUrlBatch(
        ["attachment-1", "attachment-2", "attachment-3"],
        {
          "attachment-1": [
            { width: 320, url: "https://example.com/cover.webp" },
          ],
          "attachment-2": [],
        },
      ),
    ).toEqual(["attachment-3"]);
  });

  it("requests a failed cover again once it is due for a retry", () => {
    const resolvedUrls = { "attachment-1": [], "attachment-2": [] };

    expect(
      getNextCardCoverUrlBatch(
        ["attachment-1", "attachment-2", "attachment-3"],
        resolvedUrls,
        new Set(["attachment-2"]),
      ),
    ).toEqual(["attachment-2", "attachment-3"]);
  });

  it("stops retrying a failed cover after the last delay", () => {
    expect(getCardCoverUrlRetryDelay(1)).toBe(5_000);
    expect(getCardCoverUrlRetryDelay(2)).toBe(30_000);
    expect(getCardCoverUrlRetryDelay(3)).toBeNull();
  });

  it("limits each request to the API batch size", () => {
    const publicIds = Array.from(
      { length: 51 },
      (_, index) => `attachment-${index}`,
    );

    expect(getNextCardCoverUrlBatch(publicIds, {})).toEqual(
      publicIds.slice(0, 50),
    );
  });

  it("builds responsive image attributes in ascending width order", () => {
    expect(
      getCardCoverImageAttributes([
        { width: 640, url: "https://example.com/cover-640.webp" },
        { width: 320, url: "https://example.com/cover-320.webp" },
      ]),
    ).toEqual({
      src: "https://example.com/cover-640.webp",
      srcSet:
        "https://example.com/cover-320.webp 320w, https://example.com/cover-640.webp 640w",
    });
  });

  it("returns no image attributes without a prepared preview", () => {
    expect(getCardCoverImageAttributes([])).toBeNull();
    expect(getCardCoverImageAttributes(undefined)).toBeNull();
  });
});
