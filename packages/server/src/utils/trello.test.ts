import { describe, expect, it } from "vitest";

import {
  getTrelloCardCoverSource,
  getTrelloCoverColour,
  getTrelloLabelColour,
} from "./trello";

describe("getTrelloLabelColour", () => {
  it.each([
    ["green", "#4bce97"],
    ["yellow", "#f5cd47"],
    ["orange", "#fea362"],
    ["red", "#f87168"],
    ["purple", "#9f8fef"],
    ["blue", "#579dff"],
    ["sky", "#6cc3e0"],
    ["lime", "#94c748"],
    ["pink", "#e774bb"],
    ["black", "#8590a2"],
    ["green_dark", "#1f845a"],
    ["yellow_dark", "#946f00"],
    ["orange_dark", "#c25100"],
    ["red_dark", "#c9372c"],
    ["purple_dark", "#6e5dc6"],
    ["blue_dark", "#0c66e4"],
    ["sky_dark", "#227d9b"],
    ["lime_dark", "#5b7f24"],
    ["pink_dark", "#ae4787"],
    ["black_dark", "#626f86"],
    ["green_light", "#baf3db"],
    ["yellow_light", "#f8e6a0"],
    ["orange_light", "#fedec8"],
    ["red_light", "#ffd5d2"],
    ["purple_light", "#dfd8fd"],
    ["blue_light", "#cce0ff"],
    ["sky_light", "#c6edfb"],
    ["lime_light", "#d3f1a7"],
    ["pink_light", "#fdd0ec"],
    ["black_light", "#dcdfe4"],
  ])("maps Trello colour %s to %s", (colour, expected) => {
    expect(getTrelloLabelColour(colour)).toBe(expected);
  });

  it.each([null, undefined, ""])(
    "uses a neutral colour for a colourless Trello label",
    (colour) => {
      expect(getTrelloLabelColour(colour)).toBe("#8590a2");
    },
  );

  it("uses the default Kan colour for an unknown Trello colour", () => {
    expect(getTrelloLabelColour("future_colour")).toBe("#0d9488");
  });
});

describe("Trello card covers", () => {
  it("keeps a known colour and leaves unknown or empty covers unset", () => {
    expect(getTrelloCoverColour("red_dark")).toBe("#c9372c");
    expect(getTrelloCoverColour("future_colour")).toBeNull();
    expect(getTrelloCoverColour(null)).toBeNull();
  });

  it("picks the largest available rendition of a selected uploaded background", () => {
    const url = "https://trello-backgrounds.s3.amazonaws.com/cover-large.png";
    expect(
      getTrelloCardCoverSource({
        id: "card",
        cover: {
          idUploadedBackground: "background",
          scaled: [
            {
              url: "https://trello-backgrounds.s3.amazonaws.com/cover-small.png",
              width: 320,
              height: 180,
            },
            { url, width: 1280, height: 720 },
          ],
        },
      }),
    ).toMatchObject({
      kind: "uploaded-background",
      backgroundId: "background",
      name: "cover-large.png",
      url,
    });
  });
});
