import { readdirSync, readFileSync } from "node:fs";
import { asc, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import * as cardRepo from "@kan/db/repository/card.repo";
import * as checklistRepo from "@kan/db/repository/checklist.repo";
import * as listRepo from "@kan/db/repository/list.repo";
import { boards, checklistItems, lists } from "@kan/db/schema";

import type { TestDbClient } from "./test-db";
import { createTestDb, seedTestData } from "./test-db";

async function seedBoard(db: TestDbClient) {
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
  const create = (name: string) =>
    listRepo.create(db, { name, createdBy: user.id, boardId: board!.id });
  return { user, workspace, board: board!, create };
}

const listOrder = async (db: TestDbClient, boardId: number) =>
  (
    await db
      .select({ name: lists.name })
      .from(lists)
      .where(eq(lists.boardId, boardId))
      .orderBy(asc(lists.position), asc(lists.id))
  )
    .map((list) => list.name)
    .join("");

describe("list positions", () => {
  it("appends new lists and moves them by anchor or index", async () => {
    const db = await createTestDb();
    const { board, create } = await seedBoard(db);
    const a = await create("a");
    const b = await create("b");
    const c = await create("c");
    expect(await listOrder(db, board.id)).toBe("abc");

    const move = async (listId: number, slot: listRepo.Slot) => {
      await listRepo.reorder(db, { listId, slot });
      return listOrder(db, board.id);
    };
    expect(await move(a.id, { afterId: c.id })).toBe("bca");
    expect(await move(a.id, { beforeId: b.id })).toBe("abc");
    expect(await move(c.id, { index: 0 })).toBe("cab");
    await expect(move(a.id, { afterId: a.id })).rejects.toThrow();
  });

  it("reports each list's index through nested relational queries", async () => {
    const db = await createTestDb();
    const { board, create } = await seedBoard(db);
    const a = await create("a");
    await create("b");
    await listRepo.reorder(db, { listId: a.id, slot: { index: 2 } });

    const result = await db.query.boards.findFirst({
      where: eq(boards.id, board.id),
      with: {
        lists: {
          columns: { name: true },
          extras: { index: listRepo.listIndex.as("index") },
        },
      },
    });
    expect(
      Object.fromEntries(result!.lists.map((l) => [l.name, l.index])),
    ).toEqual({ a: 1, b: 0 });
  });
});

describe("checklist item positions", () => {
  it("appends items and moves them by anchor", async () => {
    const db = await createTestDb();
    const { user, workspace, create } = await seedBoard(db);
    const list = await create("list");
    const card = await cardRepo.create(db, {
      title: "card",
      description: "",
      createdBy: user.id,
      listId: list.id,
      workspaceId: workspace.id,
      position: "end",
    });
    const checklist = await checklistRepo.create(db, {
      cardId: card.id,
      name: "todo",
      createdBy: user.id,
    });
    const items = [];
    for (const title of ["a", "b", "c"])
      items.push(
        await checklistRepo.createItem(db, {
          checklistId: checklist!.id,
          title,
          createdBy: user.id,
        }),
      );
    const order = async () =>
      (
        await db
          .select({ title: checklistItems.title })
          .from(checklistItems)
          .where(eq(checklistItems.checklistId, checklist!.id))
          .orderBy(asc(checklistItems.position))
      )
        .map((item) => item.title)
        .join("");

    expect(await order()).toBe("abc");
    await checklistRepo.reorderItem(db, {
      itemId: items[2]!.id,
      slot: { beforeId: items[0]!.id },
    });
    expect(await order()).toBe("cab");
  });
});

describe("position backfill", () => {
  it("keys rows the previous release wrote in their index order", async () => {
    const db = await createTestDb();
    const { user, board } = await seedBoard(db);
    await db.insert(lists).values(
      ["b", "a", "c"].map((name, i) => ({
        publicId: `list${name.repeat(8)}`,
        name,
        index: [1, 0, 2][i],
        createdBy: user.id,
        boardId: board.id,
      })),
    );

    const dir = "../../packages/db/migrations";
    const file = readdirSync(dir).find((f) =>
      f.endsWith("_BackfillListChecklistPosition.sql"),
    );
    for (const statement of readFileSync(`${dir}/${file}`, "utf8").split(
      "--> statement-breakpoint",
    ))
      await db.execute(sql.raw(statement));

    expect(await listOrder(db, board.id)).toBe("abc");
  });
});
