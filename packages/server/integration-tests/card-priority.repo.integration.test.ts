import { beforeAll, describe, expect, it } from "vitest";

import type { CardPriority } from "@kan/shared/constants";
import * as boardRepo from "@kan/db/repository/board.repo";
import * as cardRepo from "@kan/db/repository/card.repo";
import * as cardActivityRepo from "@kan/db/repository/cardActivity.repo";
import { boards, cards, cardsToLabels, labels, lists } from "@kan/db/schema";

import type { TestDbClient } from "./test-db";
import { createTestDb, seedTestData } from "./test-db";

const NEXT_WEEK = new Date("2026-12-10T10:00:00.000Z");

// Each describe seeds its own database: creating one runs every migration, so
// the tests inside a describe share it and the ones that write get a copy.
describe("card priority", () => {
  let db: TestDbClient;
  let userId: string;
  let workspaceId: number;
  let boardId: number;
  let listIds: number[];
  const cardIdByTitle = new Map<string, number>();

  // Seeded cards, in list order:
  //   Todo:  A urgent+label, B high, C none, D medium+label, E urgent+due date
  //   Doing: F low, G none+label, H none+due date
  const seed: {
    title: string;
    list: 0 | 1;
    priority: CardPriority | null;
    label?: true;
    dueDate?: Date;
  }[] = [
    { title: "A", list: 0, priority: "urgent", label: true },
    { title: "B", list: 0, priority: "high" },
    { title: "C", list: 0, priority: null },
    { title: "D", list: 0, priority: "medium", label: true },
    { title: "E", list: 0, priority: "urgent", dueDate: NEXT_WEEK },
    { title: "F", list: 1, priority: "low" },
    { title: "G", list: 1, priority: null, label: true },
    { title: "H", list: 1, priority: null, dueDate: NEXT_WEEK },
  ];

  const baseFilters = {
    members: [] as string[],
    labels: [] as string[],
    lists: [] as string[],
    dueDate: [] as { hasNoDueDate?: boolean }[],
    priorities: [] as ("urgent" | "high" | "medium" | "low" | "none")[],
  };

  const titlesOf = (board: {
    lists: { cards: { title: string; index: number }[] }[];
  }) => board.lists.map((list) => list.cards.map((c) => c.title));

  // Both entry points must agree: the board view and the public view.
  const filtered = async (filters: Partial<typeof baseFilters>) => {
    const byId = await boardRepo.getByPublicId(db, "board1234567", userId, {
      ...baseFilters,
      ...filters,
      type: undefined,
    });
    const bySlug = await boardRepo.getBySlug(db, "board", workspaceId, {
      ...baseFilters,
      ...filters,
    });
    expect(byId).not.toBeNull();
    expect(bySlug).not.toBeNull();
    expect(titlesOf(bySlug!)).toEqual(titlesOf(byId!));
    expect(bySlug!.lists.map((list) => list.cards.map((c) => c.index))).toEqual(
      byId!.lists.map((list) => list.cards.map((c) => c.index)),
    );
    return byId!;
  };

  const seedBoard = async () => {
    db = await createTestDb();
    cardIdByTitle.clear();
    const { user, workspace } = await seedTestData(db);
    userId = user.id;
    workspaceId = workspace.id;

    const [board] = await db
      .insert(boards)
      .values({
        publicId: "board1234567",
        name: "Board",
        slug: "board",
        visibility: "public",
        workspaceId,
        createdBy: userId,
      })
      .returning();
    boardId = board!.id;

    const insertedLists = await db
      .insert(lists)
      .values([
        {
          publicId: "list12345671",
          name: "Todo",
          index: 0,
          boardId,
          createdBy: userId,
        },
        {
          publicId: "list12345672",
          name: "Doing",
          index: 1,
          boardId,
          createdBy: userId,
        },
      ])
      .returning();
    listIds = insertedLists.map((list) => list.id);

    const [label] = await db
      .insert(labels)
      .values({ publicId: "label1234567", name: "Bug", boardId })
      .returning();

    for (const [i, item] of seed.entries()) {
      // Positions are generated per list: a < b < c in the same list.
      const position = `a${String.fromCharCode(48 + i)}`;
      const [card] = await db
        .insert(cards)
        .values({
          publicId: `card${String(i).padStart(8, "0")}`,
          title: item.title,
          index: i,
          position,
          listId: listIds[item.list]!,
          createdBy: userId,
          priority: item.priority,
          dueDate: item.dueDate ?? null,
        })
        .returning();
      cardIdByTitle.set(item.title, card!.id);
      if (item.label)
        await db
          .insert(cardsToLabels)
          .values({ cardId: card!.id, labelId: label!.id });
    }
  };

  describe("board filter", () => {
    beforeAll(seedBoard, 120_000);

    it("shows the priority of every card", async () => {
      const board = await filtered({});

      expect(
        board.lists.flatMap((list) =>
          list.cards.map((c) => [c.title, c.priority]),
        ),
      ).toEqual([
        ["A", "urgent"],
        ["B", "high"],
        ["C", null],
        ["D", "medium"],
        ["E", "urgent"],
        ["F", "low"],
        ["G", null],
        ["H", null],
      ]);
    });

    it("matches any of the chosen priorities and keeps each card's place in its list", async () => {
      const board = await filtered({ priorities: ["urgent", "high"] });

      expect(titlesOf(board)).toEqual([["A", "B", "E"], []]);
      // The index counts every card in the list, not only the visible ones.
      expect(board.lists[0]!.cards.map((c) => c.index)).toEqual([0, 1, 4]);
    });

    it("matches cards without a priority with none", async () => {
      const board = await filtered({ priorities: ["none"] });

      expect(titlesOf(board)).toEqual([["C"], ["G", "H"]]);
      expect(board.lists[1]!.cards.map((c) => c.index)).toEqual([1, 2]);
    });

    it("combines a priority with none as OR", async () => {
      const board = await filtered({ priorities: ["low", "none"] });

      expect(titlesOf(board)).toEqual([["C"], ["F", "G", "H"]]);
    });

    it("excludes every card that has another priority", async () => {
      const board = await filtered({ priorities: ["medium"] });

      expect(titlesOf(board)).toEqual([["D"], []]);
    });

    it("ANDs the priorities with a label", async () => {
      const board = await filtered({
        priorities: ["urgent", "none"],
        labels: ["label1234567"],
      });

      // A (urgent+label) and G (none+label); not E (urgent, no label),
      // not C (none, no label), not D (label but medium).
      expect(titlesOf(board)).toEqual([["A"], ["G"]]);
    });

    it("ANDs the priorities with the due date", async () => {
      const board = await filtered({
        priorities: ["urgent", "none"],
        dueDate: [{ hasNoDueDate: true }],
      });

      // A, C and G have no due date and a matching priority; E and H have a
      // due date; B, D and F have another priority.
      expect(titlesOf(board)).toEqual([["A", "C"], ["G"]]);
    });

    it("does not filter when no priority is chosen", async () => {
      const board = await filtered({});

      expect(titlesOf(board)).toEqual([
        ["A", "B", "C", "D", "E"],
        ["F", "G", "H"],
      ]);
    });
  });

  describe("card", () => {
    beforeAll(seedBoard, 120_000);

    const newCard = (priority?: CardPriority | null) =>
      cardRepo.create(db, {
        title: "New",
        description: null,
        createdBy: userId,
        listId: listIds[0]!,
        workspaceId,
        position: "end",
        priority,
      });

    const priorityOf = async (cardId: number) =>
      (
        await db.query.cards.findFirst({
          where: (c, { eq }) => eq(c.id, cardId),
        })
      )?.priority;

    it("is created without a priority by default", async () => {
      const card = await newCard();
      expect(await priorityOf(card.id)).toBeNull();
    });

    it("is created with a priority", async () => {
      const card = await newCard("high");
      expect(await priorityOf(card.id)).toBe("high");
    });

    it("keeps the priority when the field is left out, changes it and clears it with null", async () => {
      const card = await newCard("high");
      const args = { cardPublicId: card.publicId };

      const renamed = await cardRepo.update(db, { title: "Renamed" }, args);
      expect(renamed?.priority).toBe("high");

      const changed = await cardRepo.update(db, { priority: "low" }, args);
      expect(changed?.priority).toBe("low");

      const cleared = await cardRepo.update(db, { priority: null }, args);
      expect(cleared?.priority).toBeNull();
      expect(await priorityOf(card.id)).toBeNull();
    });

    it("is read by the detail, the public lookup and after a move", async () => {
      const id = cardIdByTitle.get("B")!;
      const detail = await cardRepo.getWithListAndMembersByPublicId(
        db,
        "card00000001",
      );
      expect(detail?.priority).toBe("high");

      const found = await cardRepo.getByPublicId(db, "card00000001");
      expect(found?.priority).toBe("high");

      const moved = await cardRepo.reorder(db, {
        cardId: id,
        newListId: listIds[1],
        slot: {},
      });
      expect(moved?.priority).toBe("high");
    });

    it("is read by the archived cards list", async () => {
      const id = cardIdByTitle.get("A")!;
      await cardRepo.archive(db, {
        cardId: id,
        archivedAt: new Date(),
        archivedBy: userId,
      });

      const page = await cardRepo.getArchivedByBoardId(db, boardId, {
        limit: 10,
      });

      expect(page.results.map((c) => [c.title, c.priority])).toEqual([
        ["A", "urgent"],
      ]);
    });
  });

  describe("history", () => {
    beforeAll(seedBoard, 120_000);

    it("stores the previous and the new value and reads them back from the activity page", async () => {
      const cardId = cardIdByTitle.get("B")!;
      await cardActivityRepo.bulkCreate(db, [
        {
          type: "card.updated.priority",
          cardId,
          createdBy: userId,
          fromPriority: "high",
          toPriority: "low",
        },
        {
          type: "card.updated.priority",
          cardId,
          createdBy: userId,
          fromPriority: "low",
          toPriority: null,
        },
      ]);
      await cardActivityRepo.create(db, {
        type: "card.updated.priority",
        cardId,
        createdBy: userId,
        fromPriority: null,
        toPriority: "urgent",
      });

      const page = await cardActivityRepo.getPaginatedActivities(db, cardId, {
        limit: 10,
        order: "oldest",
      });

      // Rows written by one bulk insert share a timestamp, so compare unordered.
      const pairs = (rows: { fromPriority: unknown; toPriority: unknown }[]) =>
        rows.map((a) => JSON.stringify([a.fromPriority, a.toPriority])).sort();
      const fromPage = pairs(page.activities);
      const expected = pairs([
        { fromPriority: "high", toPriority: "low" },
        { fromPriority: "low", toPriority: null },
        { fromPriority: null, toPriority: "urgent" },
      ]);
      expect(fromPage).toEqual(expected);
    });
  });
});
