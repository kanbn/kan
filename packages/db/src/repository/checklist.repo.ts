import { and, asc, count, eq, isNull } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";

import type { dbClient } from "@kan/db/client";
import { cards, checklistItems, checklists } from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

import type { Slot } from "./position";
import { appendPositions, neighbours } from "./position";

const checklistSiblings = (cardId: number) => ({
  table: checklists,
  id: checklists.id,
  position: checklists.position,
  where: and(eq(checklists.cardId, cardId), isNull(checklists.deletedAt)),
  parent: { table: cards, id: cards.id, value: cardId },
});

const itemSiblings = (checklistId: number) => ({
  table: checklistItems,
  id: checklistItems.id,
  position: checklistItems.position,
  where: and(
    eq(checklistItems.checklistId, checklistId),
    isNull(checklistItems.deletedAt),
  ),
  parent: { table: checklists, id: checklists.id, value: checklistId },
});

export const getCount = async (db: dbClient) => {
  const result = await db
    .select({ count: count() })
    .from(checklists)
    .where(isNull(checklists.deletedAt));
  return result[0]?.count ?? 0;
};

export const getCountItems = async (db: dbClient) => {
  const result = await db
    .select({ count: count() })
    .from(checklistItems)
    .where(isNull(checklistItems.deletedAt));
  return result[0]?.count ?? 0;
};

export const create = async (
  db: dbClient,
  checklistInput: {
    cardId: number;
    name: string;
    createdBy: string;
  },
) => {
  return db.transaction(async (tx) => {
    const [result] = await tx
      .insert(checklists)
      .values({
        publicId: generateUID(),
        name: checklistInput.name,
        createdBy: checklistInput.createdBy,
        cardId: checklistInput.cardId,
        position: generateKeyBetween(
          ...(await neighbours(tx, checklistSiblings(checklistInput.cardId))),
        ),
      })
      .returning({
        id: checklists.id,
        publicId: checklists.publicId,
        name: checklists.name,
      });

    return result;
  });
};

export const createItem = async (
  db: dbClient,
  checklistItemInput: {
    checklistId: number;
    title: string;
    createdBy: string;
    completed?: boolean;
  },
) => {
  return db.transaction(async (tx) => {
    const [result] = await tx
      .insert(checklistItems)
      .values({
        publicId: generateUID(),
        title: checklistItemInput.title,
        createdBy: checklistItemInput.createdBy,
        checklistId: checklistItemInput.checklistId,
        position: generateKeyBetween(
          ...(await neighbours(
            tx,
            itemSiblings(checklistItemInput.checklistId),
          )),
        ),
        completed: checklistItemInput.completed ?? false,
      })
      .returning({
        id: checklistItems.id,
        publicId: checklistItems.publicId,
        title: checklistItems.title,
        completed: checklistItems.completed,
      });

    return result;
  });
};

export const getChecklistByPublicId = async (
  db: dbClient,
  checklistPublicId: string,
) => {
  const checklist = await db.query.checklists.findFirst({
    where: and(
      eq(checklists.publicId, checklistPublicId),
      isNull(checklists.deletedAt),
    ),
    with: {
      card: {
        with: {
          list: {
            with: {
              board: {
                with: {
                  workspace: true,
                },
              },
            },
          },
        },
      },
    },
  });

  // Deleting a card leaves its checklists' deletedAt unset.
  return checklist?.card.deletedAt ? undefined : checklist;
};

export const getItemsByChecklistId = (db: dbClient, checklistId: number) =>
  db.query.checklistItems.findMany({
    columns: { publicId: true, title: true, completed: true },
    where: and(
      eq(checklistItems.checklistId, checklistId),
      isNull(checklistItems.deletedAt),
    ),
    orderBy: [asc(checklistItems.position), asc(checklistItems.id)],
  });

export const getChecklistItemByPublicIdWithChecklist = async (
  db: dbClient,
  checklistItemPublicId: string,
) => {
  const item = await db.query.checklistItems.findFirst({
    where: and(
      eq(checklistItems.publicId, checklistItemPublicId),
      isNull(checklistItems.deletedAt),
    ),
    with: {
      checklist: {
        with: {
          card: {
            with: {
              list: {
                with: {
                  board: {
                    with: { workspace: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  return item?.checklist.card.deletedAt ? undefined : item;
};

export const updateItemById = async (
  db: dbClient,
  args: { id: number; title?: string; completed?: boolean },
) => {
  const [result] = await db
    .update(checklistItems)
    .set({
      ...(args.title !== undefined ? { title: args.title } : {}),
      ...(args.completed !== undefined ? { completed: args.completed } : {}),
      updatedAt: new Date(),
    })
    .where(eq(checklistItems.id, args.id))
    .returning({
      publicId: checklistItems.publicId,
      title: checklistItems.title,
      completed: checklistItems.completed,
    });

  return result;
};

export const softDeleteItemById = async (
  db: dbClient,
  args: { id: number; deletedAt: Date; deletedBy: string },
) => {
  const [result] = await db
    .update(checklistItems)
    .set({ deletedAt: args.deletedAt, deletedBy: args.deletedBy })
    .where(eq(checklistItems.id, args.id))
    .returning({ id: checklistItems.id });

  return result;
};

export const softDeleteAllItemsByChecklistId = async (
  db: dbClient,
  args: { checklistId: number; deletedAt: Date; deletedBy: string },
) => {
  const result = await db
    .update(checklistItems)
    .set({ deletedAt: args.deletedAt, deletedBy: args.deletedBy })
    .where(
      and(
        eq(checklistItems.checklistId, args.checklistId),
        isNull(checklistItems.deletedAt),
      ),
    )
    .returning({ id: checklistItems.id });

  return result;
};

export const softDeleteById = async (
  db: dbClient,
  args: { id: number; deletedAt: Date; deletedBy: string },
) => {
  const [result] = await db
    .update(checklists)
    .set({ deletedAt: args.deletedAt, deletedBy: args.deletedBy })
    .where(eq(checklists.id, args.id))
    .returning({ id: checklists.id });

  return result;
};

export const updateChecklistById = async (
  db: dbClient,
  args: { id: number; name: string },
) => {
  const [result] = await db
    .update(checklists)
    .set({ name: args.name, updatedAt: new Date() })
    .where(eq(checklists.id, args.id))
    .returning({ publicId: checklists.publicId, name: checklists.name });
  return result;
};

export const bulkCreate = async (
  db: dbClient,
  checklistInput: {
    cardId: number;
    name: string;
    createdBy: string;
    index: number;
  }[],
) => {
  if (checklistInput.length === 0) return [];

  return db.transaction(async (tx) => {
    const keys = await appendPositions(
      tx,
      checklistInput,
      (row) => row.cardId,
      checklistSiblings,
    );
    const allValuesToInsert = checklistInput.map(
      ({ index: _index, ...item }, i) => ({
        publicId: generateUID(),
        ...item,
        position: keys[i],
      }),
    );

    return tx
      .insert(checklists)
      .values(allValuesToInsert)
      .returning({ id: checklists.id, publicId: checklists.publicId });
  });
};

export const bulkCreateItems = async (
  db: dbClient,
  checklistItemInput: {
    checklistId: number;
    title: string;
    createdBy: string;
    index: number;
    completed: boolean;
  }[],
) => {
  if (checklistItemInput.length === 0) return [];

  return db.transaction(async (tx) => {
    const keys = await appendPositions(
      tx,
      checklistItemInput,
      (row) => row.checklistId,
      itemSiblings,
    );
    const allValuesToInsert = checklistItemInput.map(
      ({ index: _index, ...item }, i) => ({
        publicId: generateUID(),
        ...item,
        position: keys[i],
      }),
    );

    return tx.insert(checklistItems).values(allValuesToInsert).returning({
      id: checklistItems.id,
      publicId: checklistItems.publicId,
      title: checklistItems.title,
      completed: checklistItems.completed,
    });
  });
};

export const reorderItem = async (
  db: dbClient,
  args: { itemId: number; slot: Slot },
) => {
  return db.transaction(async (tx) => {
    const item = await tx.query.checklistItems.findFirst({
      columns: { checklistId: true },
      where: and(
        eq(checklistItems.id, args.itemId),
        isNull(checklistItems.deletedAt),
      ),
    });

    if (!item)
      throw new Error(`Checklist item not found for ID ${args.itemId}`);

    const [updated] = await tx
      .update(checklistItems)
      .set({
        position: generateKeyBetween(
          ...(await neighbours(
            tx,
            itemSiblings(item.checklistId),
            args.slot,
            args.itemId,
          )),
        ),
      })
      .where(eq(checklistItems.id, args.itemId))
      .returning({
        publicId: checklistItems.publicId,
        title: checklistItems.title,
        completed: checklistItems.completed,
      });

    if (!updated)
      throw new Error(`Failed to update checklist item with ID ${args.itemId}`);

    return updated;
  });
};
