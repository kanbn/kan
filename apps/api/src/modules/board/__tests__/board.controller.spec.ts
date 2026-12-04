import { GUARDS_METADATA } from "@nestjs/common/constants";
import { describe, expect, it } from "vitest";

import { AuthGuard } from "../../../common/guards/auth.guard.js";
import {
  BoardController,
  PublicBoardController,
  WorkspaceBoardController,
} from "../board.controller.js";
import {
  ArchivedCardsSchema,
  BoardBySlugQuerySchema,
  BoardBySlugSchema,
  BoardDetailQuerySchema,
  BoardDetailSchema,
  BoardListQuerySchema,
} from "../dto/board.dto.js";

const guardsOf = (target: object) =>
  (Reflect.getMetadata(GUARDS_METADATA, target) as unknown[] | undefined) ?? [];

describe("board controllers", () => {
  it("guard every board route except the public slug view", () => {
    expect(guardsOf(WorkspaceBoardController)).toContain(AuthGuard);
    expect(guardsOf(BoardController)).toContain(AuthGuard);
    expect(guardsOf(PublicBoardController)).toEqual([]);
  });
});

describe("board query DTOs", () => {
  it("accept a single filter value or repeated values", () => {
    expect(
      BoardDetailQuerySchema.parse({ members: "member_12345" }).members,
    ).toEqual(["member_12345"]);
    expect(
      BoardDetailQuerySchema.parse({ labels: ["label_123456", "label_654321"] })
        .labels,
    ).toHaveLength(2);
    expect(BoardDetailQuerySchema.parse({}).cardView).toBe("full");
  });

  it("parse archived from its query-string form", () => {
    expect(BoardListQuerySchema.parse({ archived: "true" }).archived).toBe(
      true,
    );
    expect(BoardListQuerySchema.parse({ archived: "false" }).archived).toBe(
      false,
    );
  });
});

describe("board priority filter query", () => {
  it("accepts a single priority or repeated priorities, including none", () => {
    expect(
      BoardDetailQuerySchema.parse({ priorities: "urgent" }).priorities,
    ).toEqual(["urgent"]);
    expect(
      BoardDetailQuerySchema.parse({ priorities: ["high", "none"] }).priorities,
    ).toEqual(["high", "none"]);
    expect(
      BoardBySlugQuerySchema.parse({ priorities: ["low", "none"] }).priorities,
    ).toEqual(["low", "none"]);
  });

  it("leaves the filter out when it is not asked for", () => {
    expect(BoardDetailQuerySchema.parse({}).priorities).toBeUndefined();
    expect(BoardBySlugQuerySchema.parse({}).priorities).toBeUndefined();
  });

  it.each(["critical", "", "URGENT"])(
    "rejects the unknown value %j",
    (value) => {
      expect(
        BoardDetailQuerySchema.safeParse({ priorities: value }).success,
      ).toBe(false);
      expect(
        BoardBySlugQuerySchema.safeParse({ priorities: [value] }).success,
      ).toBe(false);
    },
  );
});

describe("board priority in responses", () => {
  const priority = ["urgent", "high", "medium", "low"];

  it("is on the cards of the board, the public board and the archived list", () => {
    const boardCard =
      BoardDetailSchema.shape.lists.element.shape.cards.element.shape;
    const publicCard =
      BoardBySlugSchema.shape.lists.element.shape.cards.element.shape;
    const archivedCard = ArchivedCardsSchema.shape.results.element.shape;

    for (const shape of [boardCard, publicCard, archivedCard]) {
      expect(shape).toHaveProperty("priority");
      for (const value of [...priority, null])
        expect(shape.priority.safeParse(value).success).toBe(true);
      expect(shape.priority.safeParse("critical").success).toBe(false);
    }
  });
});
