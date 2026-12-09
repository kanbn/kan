import { describe, expect, it } from "vitest";

import { filterActivities, matchesActivityFilter } from "./activityFilters";

const activities = [
  { publicId: "1", type: "card.created" },
  { publicId: "2", type: "card.updated.comment.added" },
  { publicId: "3", type: "card.updated.title" },
  { publicId: "4", type: "card.updated.comment.added" },
];

const ids = (items: { publicId: string }[]) =>
  items.map((item) => item.publicId);

describe("filterActivities", () => {
  it("keeps only comments on the comments tab", () => {
    expect(ids(filterActivities(activities, "comments"))).toEqual(["2", "4"]);
  });

  it("drops comments on the activity tab", () => {
    expect(ids(filterActivities(activities, "activity"))).toEqual(["1", "3"]);
  });

  it("returns everything, unchanged, on the all tab", () => {
    expect(filterActivities(activities, "all")).toBe(activities);
  });

  it("keeps the original order", () => {
    const reversed = [...activities].reverse();
    expect(ids(filterActivities(reversed, "comments"))).toEqual(["4", "2"]);
  });
});

describe("matchesActivityFilter", () => {
  it("matches every activity on the all tab", () => {
    expect(
      activities.every((activity) => matchesActivityFilter(activity, "all")),
    ).toBe(true);
  });
});
