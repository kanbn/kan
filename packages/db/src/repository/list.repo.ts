import { and, count, eq, isNull, sql } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";

import type { dbClient } from "@kan/db/client";
import { boards, lists } from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

import type { DbTransaction, Siblings, Slot } from "./position";
import { appendPositions, neighbours as siblingNeighbours } from "./position";

export type { Slot } from "./position";

/** A list's zero-based place on its board, for relational query `extras`. */
export const listIndex = sql<number>`(select count(*)::int from "list" l where l."boardId" = ${lists.boardId} and l."deletedAt" is null and l."position" < ${lists.position})`;

const boardSiblings = (boardId: number): Siblings => ({
  table: lists,
  id: lists.id,
  position: lists.position,
  where: and(eq(lists.boardId, boardId), isNull(lists.deletedAt)),
  parent: { table: boards, id: boards.id, value: boardId },
});

const neighbours = (
  tx: DbTransaction,
  boardId: number,
  slot?: Slot,
  listId?: number,
) => siblingNeighbours(tx, boardSiblings(boardId), slot, listId);

export const getCount = async (db: dbClient) => {
  const result = await db
    .select({ count: count() })
    .from(lists)
    .where(isNull(lists.deletedAt));

  return result[0]?.count ?? 0;
};

export const create = async (
  db: dbClient,
  listInput: {
    name: string;
    createdBy: string;
    boardId: number;
    importId?: number;
  },
) => {
  return db.transaction(async (tx) => {
    const [result] = await tx
      .insert(lists)
      .values({
        publicId: generateUID(),
        name: listInput.name,
        createdBy: listInput.createdBy,
        boardId: listInput.boardId,
        position: generateKeyBetween(
          ...(await neighbours(tx, listInput.boardId)),
        ),
        importId: listInput.importId,
      })
      .returning({
        id: lists.id,
        publicId: lists.publicId,
        boardId: lists.boardId,
        name: lists.name,
      });

    if (!result)
      throw new Error(`Failed to create list for board ${listInput.boardId}`);

    return result;
  });
};

export const bulkCreate = async (
  db: dbClient,
  listInput: {
    publicId: string;
    name: string;
    createdBy: string;
    boardId: number;
    index: number;
    importId?: number;
  }[],
) => {
  if (listInput.length === 0) return [];

  return db.transaction(async (tx) => {
    const keys = await appendPositions(
      tx,
      listInput,
      (row) => row.boardId,
      boardSiblings,
    );
    return tx
      .insert(lists)
      .values(
        listInput.map(({ index: _index, ...list }, i) => ({
          ...list,
          position: keys[i],
        })),
      )
      .returning();
  });
};

export const getByPublicId = async (db: dbClient, listPublicId: string) => {
  const result = await db.query.lists.findFirst({
    columns: {
      id: true,
      publicId: true,
      name: true,
      boardId: true,
    },
    with: {
      board: {
        columns: { publicId: true, workspaceId: true, type: true },
      },
    },
    where: and(eq(lists.publicId, listPublicId), isNull(lists.deletedAt)),
  });

  if (!result) return result;

  const { board, ...list } = result;

  return {
    ...list,
    workspaceId: board.workspaceId,
    boardPublicId: board.publicId,
    boardType: board.type,
  };
};

export const update = async (
  db: dbClient,
  listInput: {
    name: string;
  },
  args: {
    listPublicId: string;
  },
) => {
  const [result] = await db
    .update(lists)
    .set({ name: listInput.name })
    .where(and(eq(lists.publicId, args.listPublicId), isNull(lists.deletedAt)))
    .returning({
      publicId: lists.publicId,
      name: lists.name,
    });

  return result;
};

export const reorder = async (
  db: dbClient,
  args: { listId: number; slot: Slot },
) => {
  return db.transaction(async (tx) => {
    const list = await tx.query.lists.findFirst({
      columns: { boardId: true },
      where: and(eq(lists.id, args.listId), isNull(lists.deletedAt)),
    });

    if (!list) throw new Error(`List not found for ID ${args.listId}`);

    const [updatedList] = await tx
      .update(lists)
      .set({
        position: generateKeyBetween(
          ...(await neighbours(tx, list.boardId, args.slot, args.listId)),
        ),
      })
      .where(eq(lists.id, args.listId))
      .returning({ publicId: lists.publicId, name: lists.name });

    return updatedList;
  });
};

export const softDeleteAllByBoardId = async (
  db: dbClient,
  args: {
    boardId: number;
    deletedAt: Date;
    deletedBy: string;
  },
) => {
  const result = await db
    .update(lists)
    .set({ deletedAt: args.deletedAt, deletedBy: args.deletedBy })
    .where(and(eq(lists.boardId, args.boardId), isNull(lists.deletedAt)))
    .returning({
      id: lists.id,
    });

  return result;
};

export const softDeleteById = async (
  db: dbClient,
  args: {
    listId: number;
    deletedAt: Date;
    deletedBy: string;
  },
) => {
  const [result] = await db
    .update(lists)
    .set({ deletedAt: args.deletedAt, deletedBy: args.deletedBy })
    .where(and(eq(lists.id, args.listId), isNull(lists.deletedAt)))
    .returning({ id: lists.id, boardId: lists.boardId });

  if (!result) throw new Error(`Unable to soft delete list ID ${args.listId}`);

  return result;
};

export const getWorkspaceAndListIdByListPublicId = async (
  db: dbClient,
  listPublicId: string,
) => {
  const result = await db.query.lists.findFirst({
    columns: { id: true, name: true, createdBy: true },
    where: and(eq(lists.publicId, listPublicId), isNull(lists.deletedAt)),
    with: {
      board: {
        columns: {
          id: true,
          publicId: true,
          workspaceId: true,
          name: true,
          type: true,
        },
      },
    },
  });

  return result
    ? {
        id: result.id,
        publicId: listPublicId,
        name: result.name,
        createdBy: result.createdBy,
        workspaceId: result.board.workspaceId,
        boardId: result.board.id,
        boardType: result.board.type,
        boardPublicId: result.board.publicId,
        boardName: result.board.name,
      }
    : null;
};
