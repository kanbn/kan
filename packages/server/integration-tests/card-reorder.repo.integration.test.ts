import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import * as cardRepo from "@kan/db/repository/card.repo";
import { boards, cards, lists } from "@kan/db/schema";

import { createTestDb, seedTestData } from "./test-db";

describe("card reorder", () => {
  it("moves a card within its list when only an index is given", async () => {
    const db = await createTestDb();
    const { user, workspace } = await seedTestData(db);

    const [board] = await db
      .insert(boards)
      .values({
        publicId: "board1234567",
        name: "Test board",
        slug: "test-board",
        createdBy: user.id,
        workspaceId: workspace.id,
      })
      .returning();
    const [list] = await db
      .insert(lists)
      .values({
        publicId: "list12345678",
        name: "Test list",
        index: 0,
        createdBy: user.id,
        boardId: board!.id,
      })
      .returning();
    const inserted = await db
      .insert(cards)
      .values(
        ["a", "b", "c"].map((title, index) => ({
          publicId: `card${title.repeat(8)}`,
          title,
          position: `a${index}`,
          createdBy: user.id,
          listId: list!.id,
        })),
      )
      .returning();

    await cardRepo.reorder(db, {
      cardId: inserted[0]!.id,
      slot: { index: 2 },
      newListId: undefined,
    });

    const order = await db
      .select({ title: cards.title })
      .from(cards)
      .where(eq(cards.listId, list!.id))
      .orderBy(asc(cards.position));
    expect(order.map((card) => card.title)).toEqual(["b", "c", "a"]);
  });

  it("places a card next to a named card or at an index", async () => {
    const db = await createTestDb();
    const { user, workspace } = await seedTestData(db);

    const [board] = await db
      .insert(boards)
      .values({
        publicId: "board1234567",
        name: "Test board",
        slug: "test-board",
        createdBy: user.id,
        workspaceId: workspace.id,
      })
      .returning();
    const [list] = await db
      .insert(lists)
      .values({
        publicId: "list12345678",
        name: "Test list",
        index: 0,
        createdBy: user.id,
        boardId: board!.id,
      })
      .returning();
    const [a, b, c] = await db
      .insert(cards)
      .values(
        ["a", "b", "c"].map((title, index) => ({
          publicId: `card${title.repeat(8)}`,
          title,
          position: `a${index}`,
          createdBy: user.id,
          listId: list!.id,
        })),
      )
      .returning();

    const move = async (cardId: number, slot: cardRepo.Slot) => {
      await cardRepo.reorder(db, { cardId, slot, newListId: undefined });
      const order = await db
        .select({ title: cards.title })
        .from(cards)
        .orderBy(asc(cards.position));
      return order.map((card) => card.title).join("");
    };

    expect(await move(a!.id, { afterCardId: c!.id })).toBe("bca");
    expect(await move(a!.id, { beforeCardId: b!.id })).toBe("abc");
    expect(await move(a!.id, { afterCardId: b!.id })).toBe("bac");
    expect(await move(b!.id, { index: 99 })).toBe("acb");
    expect(await move(b!.id, { index: 0 })).toBe("bac");
    expect(await move(c!.id, { index: 1 })).toBe("bca");
    await expect(move(a!.id, { afterCardId: a!.id })).rejects.toThrow();

    const [legacy] = await db
      .insert(cards)
      .values({
        publicId: "carddddddddd",
        title: "d",
        createdBy: user.id,
        listId: list!.id,
      })
      .returning();
    expect(await move(b!.id, { afterCardId: legacy!.id })).toBe("cabd");
  });

  it("keeps order through repeated moves into one slot and across lists", async () => {
    const db = await createTestDb();
    const { user, workspace } = await seedTestData(db);

    const [board] = await db
      .insert(boards)
      .values({
        publicId: "board1234567",
        name: "Test board",
        slug: "test-board",
        createdBy: user.id,
        workspaceId: workspace.id,
      })
      .returning();
    const [from, to] = await db
      .insert(lists)
      .values(
        [0, 1].map((index) => ({
          publicId: `list1234567${index}`,
          name: `List ${index}`,
          index,
          createdBy: user.id,
          boardId: board!.id,
        })),
      )
      .returning();

    const create = (title: string, listId: number) =>
      cardRepo.create(db, {
        title,
        description: null,
        createdBy: user.id,
        listId,
        workspaceId: workspace.id,
        position: "end",
      });

    const first = await create("first", to!.id);
    await create("last", to!.id);
    const titles = Array.from({ length: 40 }, (_, i) => `${i}`);
    for (const title of titles) {
      const card = await create(title, from!.id);
      await cardRepo.reorder(db, {
        cardId: card.id,
        slot: { index: 1 },
        newListId: to!.id,
      });
    }
    await cardRepo.reorder(db, {
      cardId: first.id,
      slot: {},
      newListId: undefined,
    });

    const order = await db
      .select({ title: cards.title, listId: cards.listId })
      .from(cards)
      .orderBy(asc(cards.position), asc(cards.id));
    expect(order.every((card) => card.listId === to!.id)).toBe(true);
    expect(order.map((card) => card.title)).toEqual([
      ...titles.reverse(),
      "last",
      "first",
    ]);
  });
});
