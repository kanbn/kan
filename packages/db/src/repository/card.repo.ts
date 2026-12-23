import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  sql,
} from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";

import type { dbClient } from "@kan/db/client";
import {
  cardActivities,
  cardAttachments,
  cards,
  cardsToLabels,
  cardToWorkspaceMembers,
  checklistItems,
  checklists,
  labels,
  lists,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

import type { DbTransaction, Siblings, Slot } from "./position";
import {
  coverAttachmentProjection,
  resolveCoverAttachment,
} from "./cardAttachment.repo";
import { afterCursor, toPage } from "./pagination";
import { neighbours as siblingNeighbours } from "./position";

// Cards that are on the board: the only ones that hold a position in a list.
export const activeCard = sql`(${cards.deletedAt} is null and ${cards.archivedAt} is null)`;

export type { Slot } from "./position";

const cardSiblings = (listId: number): Siblings => ({
  table: cards,
  id: cards.id,
  position: cards.position,
  where: and(eq(cards.listId, listId), activeCard),
  parent: { table: lists, id: lists.id, value: listId },
});

const neighbours = (
  tx: DbTransaction,
  listId: number,
  slot?: Slot,
  cardId?: number,
) => siblingNeighbours(tx, cardSiblings(listId), slot, cardId);

export const getCount = async (db: dbClient) => {
  const result = await db
    .select({ count: count() })
    .from(cards)
    .where(isNull(cards.deletedAt));

  return result[0]?.count ?? 0;
};

export const create = async (
  db: dbClient,
  cardInput: {
    title: string;
    description: string | null;
    createdBy: string;
    listId: number;
    workspaceId: number;
    position: "start" | "end" | Slot;
    dueDate?: Date | null;
    coverColourCode?: string | null;
    coverSize?: "normal" | "full";
  },
) => {
  return db.transaction(async (tx) => {
    const slot =
      cardInput.position === "start"
        ? { index: 0 }
        : cardInput.position === "end"
          ? {}
          : cardInput.position;
    const position = generateKeyBetween(
      ...(await neighbours(tx, cardInput.listId, slot)),
    );

    const [counterResult] = await tx
      .update(workspaces)
      .set({ cardCounter: sql`${workspaces.cardCounter} + 1` })
      .where(eq(workspaces.id, cardInput.workspaceId))
      .returning({ cardCounter: workspaces.cardCounter });

    if (!counterResult)
      throw new Error(`Workspace ${cardInput.workspaceId} not found`);

    const cardNumber = counterResult.cardCounter;

    const result = await tx
      .insert(cards)
      .values({
        publicId: generateUID(),
        title: cardInput.title,
        description: cardInput.description,
        createdBy: cardInput.createdBy,
        listId: cardInput.listId,
        position,
        cardNumber,
        dueDate: cardInput.dueDate ?? null,
        coverColourCode: cardInput.coverColourCode ?? null,
        coverSize: cardInput.coverSize ?? "normal",
      })
      .returning({
        id: cards.id,
        listId: cards.listId,
        publicId: cards.publicId,
        cardNumber: cards.cardNumber,
      });

    if (!result[0]) throw new Error("Unable to create card");

    await tx.insert(cardActivities).values({
      publicId: generateUID(),
      cardId: result[0].id,
      type: "card.created",
      createdBy: cardInput.createdBy,
    });

    return result[0];
  });
};

/**
 * Labels are board-scoped (labels.boardId) but _card_labels stores only
 * (cardId, labelId), so the database cannot reject a card being linked to a
 * label from another board. Every writer below goes through this, which is why
 * it lives here rather than in the routers: the permission checks upstream are
 * all workspace-scoped, and a workspace holds many boards.
 *
 * A card's board is not a property of the card, it is a property of whatever
 * list its listId currently points at, and card.update can repoint that. So the
 * check and the insert run in one transaction with the CARD rows locked
 * (FOR UPDATE OF card): a concurrent card move blocks until this commits.
 *
 * Scope of that lock, stated rather than implied: it covers card.listId
 * changing. It does NOT lock lists, so it would not stop a writer that
 * retargeted a list to another board without touching the card row. Nothing
 * mutates lists.boardId today, so that path does not exist yet.
 *
 * Throws on any mismatch rather than filtering. A caller wanting a subset must
 * select it before calling, so a drop is a decision rather than a side effect.
 */

export const cardLabelViolations = [
  "card_not_found",
  "label_not_found",
  "board_mismatch",
] as const;
export type CardLabelViolation = (typeof cardLabelViolations)[number];

/**
 * Distinguishes the three ways a card-label link can be illegitimate. Callers
 * map these to a status code; a bare Error left every writer that did not
 * pre-validate reporting a client-correctable input as a 500, and reported a
 * missing row as a board mismatch.
 */
export class CardLabelBoardError extends Error {
  constructor(
    readonly violation: CardLabelViolation,
    readonly cardId: number,
    readonly labelId: number,
  ) {
    super(
      violation === "card_not_found"
        ? `Card ${cardId} not found`
        : violation === "label_not_found"
          ? `Label ${labelId} not found`
          : `Label ${labelId} does not belong to the board of card ${cardId}`,
    );
    this.name = "CardLabelBoardError";
  }
}

export const assertCardLabelBoardsMatch = async (
  tx: DbTransaction,
  pairs: { cardId: number; labelId: number }[],
) => {
  if (!pairs.length) return;

  {
    const cardIds = [...new Set(pairs.map((pair) => pair.cardId))];
    const labelIds = [...new Set(pairs.map((pair) => pair.labelId))];

    const cardBoards = await tx
      .select({ cardId: cards.id, boardId: lists.boardId })
      .from(cards)
      .innerJoin(lists, eq(cards.listId, lists.id))
      .where(inArray(cards.id, cardIds))
      .orderBy(cards.id)
      .for("update", { of: cards });

    const labelBoards = await tx
      .select({ labelId: labels.id, boardId: labels.boardId })
      .from(labels)
      .where(inArray(labels.id, labelIds));

    const boardOfCard = new Map(cardBoards.map((r) => [r.cardId, r.boardId]));
    const boardOfLabel = new Map(
      labelBoards.map((r) => [r.labelId, r.boardId]),
    );

    for (const pair of pairs) {
      const cardBoardId = boardOfCard.get(pair.cardId);
      const labelBoardId = boardOfLabel.get(pair.labelId);

      // An unknown card or label fails closed: without both boards there is no
      // evidence the link is legitimate.
      if (cardBoardId === undefined)
        throw new CardLabelBoardError(
          "card_not_found",
          pair.cardId,
          pair.labelId,
        );

      if (labelBoardId === undefined)
        throw new CardLabelBoardError(
          "label_not_found",
          pair.cardId,
          pair.labelId,
        );

      if (cardBoardId !== labelBoardId)
        throw new CardLabelBoardError(
          "board_mismatch",
          pair.cardId,
          pair.labelId,
        );
    }
  }
};

const insertCardLabelsCheckedTx = async (
  db: dbClient,
  pairs: { cardId: number; labelId: number }[],
) => {
  return db.transaction(async (tx) => {
    await assertCardLabelBoardsMatch(tx, pairs);

    return tx
      .insert(cardsToLabels)
      .values(pairs)
      .onConflictDoNothing()
      .returning();
  });
};

export const bulkCreateCardLabelRelationships = async (
  db: dbClient,
  cardLabelRelationshipInput: {
    cardId: number;
    labelId: number;
  }[],
) => {
  if (!cardLabelRelationshipInput.length) return [];

  return insertCardLabelsCheckedTx(db, cardLabelRelationshipInput);
};

export const bulkCreateCardWorkspaceMemberRelationships = async (
  db: dbClient,
  cardWorkspaceMemberRelationshipInput: {
    cardId: number;
    workspaceMemberId: number;
  }[],
) => {
  const result = await db
    .insert(cardToWorkspaceMembers)
    .values(cardWorkspaceMemberRelationshipInput)
    .returning();

  return result;
};

export const update = async (
  db: dbClient,
  cardInput: {
    title?: string;
    description?: string | null;
    dueDate?: Date | null;
  },
  args: {
    cardPublicId: string;
  },
) => {
  const [result] = await db
    .update(cards)
    .set({
      title: cardInput.title,
      description: cardInput.description,
      dueDate: cardInput.dueDate !== undefined ? cardInput.dueDate : undefined,
      updatedAt: new Date(),
    })
    .where(and(eq(cards.publicId, args.cardPublicId), isNull(cards.deletedAt)))
    .returning({
      id: cards.id,
      publicId: cards.publicId,
      title: cards.title,
      description: cards.description,
      dueDate: cards.dueDate,
    });

  return result;
};

export const updateCover = async (
  db: dbClient,
  input: {
    cardPublicId: string;
    coverColourCode: string | null;
    coverAttachmentPublicId?: string | null;
    coverSize: "normal" | "full";
    createdBy: string;
  },
) => {
  return db.transaction(async (tx) => {
    const [lockedCard] = await tx
      .select({ id: cards.id })
      .from(cards)
      .where(
        and(eq(cards.publicId, input.cardPublicId), isNull(cards.deletedAt)),
      )
      .for("update");

    if (!lockedCard) return undefined;

    let coverAttachmentId: number | null = null;

    if (input.coverAttachmentPublicId) {
      const [attachment] = await tx
        .select({ id: cardAttachments.id })
        .from(cardAttachments)
        .where(
          and(
            eq(cardAttachments.cardId, lockedCard.id),
            eq(cardAttachments.publicId, input.coverAttachmentPublicId),
            isNull(cardAttachments.deletedAt),
          ),
        )
        .for("update");

      if (!attachment) return undefined;
      coverAttachmentId = attachment.id;
    }

    const [card] = await tx
      .update(cards)
      .set({
        coverColourCode: input.coverColourCode,
        coverAttachmentId,
        coverSize: input.coverSize,
        updatedAt: new Date(),
      })
      .where(eq(cards.id, lockedCard.id))
      .returning({
        id: cards.id,
        publicId: cards.publicId,
        title: cards.title,
        description: cards.description,
        dueDate: cards.dueDate,
        coverColourCode: cards.coverColourCode,
        coverAttachmentId: cards.coverAttachmentId,
        coverSize: cards.coverSize,
      });

    if (!card) return undefined;

    await tx.insert(cardActivities).values({
      publicId: generateUID(),
      type: "card.updated.cover",
      cardId: card.id,
      createdBy: input.createdBy,
    });

    return card;
  });
};

export const getByPublicId = async (db: dbClient, cardPublicId: string) => {
  const card = await db.query.cards.findFirst({
    columns: {
      id: true,
      publicId: true,
      title: true,
      description: true,
      listId: true,
      dueDate: true,
      archivedAt: true,
      deletedAt: true,
      coverColourCode: true,
      coverSize: true,
    },
    with: {
      coverAttachment: coverAttachmentProjection,
      list: {
        columns: {
          publicId: true,
          name: true,
        },
      },
    },
    where: eq(cards.publicId, cardPublicId),
  });

  return card && { ...card, coverAttachment: resolveCoverAttachment(card) };
};

export const getCardLabelRelationship = async (
  db: dbClient,
  args: { cardId: number; labelId: number },
) => {
  return db.query.cardsToLabels.findFirst({
    where: and(
      eq(cardsToLabels.cardId, args.cardId),
      eq(cardsToLabels.labelId, args.labelId),
    ),
  });
};

export const bulkCreate = async (
  db: dbClient,
  cardInput: {
    publicId: string;
    title: string;
    description: string | null;
    createdBy: string;
    listId: number;
    workspaceId: number;
    index: number;
    importId?: number;
    dueDate?: Date | null;
    coverColourCode?: string | null;
    coverSize?: "normal" | "full";
  }[],
) => {
  if (cardInput.length === 0) return [];

  return db.transaction(async (tx) => {
    const byList = new Map<number, typeof cardInput>();
    for (const item of cardInput) {
      const arr = byList.get(item.listId) ?? [];
      arr.push(item);
      byList.set(item.listId, arr);
    }

    // Atomically reserve a contiguous range of cardNumbers per workspace by
    // bumping cardCounter once per workspace.
    const countsByWorkspace = new Map<number, number>();
    for (const item of cardInput) {
      countsByWorkspace.set(
        item.workspaceId,
        (countsByWorkspace.get(item.workspaceId) ?? 0) + 1,
      );
    }

    const cardNumberByWorkspaceQueue = new Map<number, number[]>();
    for (const [workspaceId, count] of countsByWorkspace.entries()) {
      const [counterResult] = await tx
        .update(workspaces)
        .set({ cardCounter: sql`${workspaces.cardCounter} + ${count}` })
        .where(eq(workspaces.id, workspaceId))
        .returning({ cardCounter: workspaces.cardCounter });

      if (!counterResult) throw new Error(`Workspace ${workspaceId} not found`);

      const last = counterResult.cardCounter;
      const start = last - count + 1;
      const queue: number[] = [];
      for (let n = start; n <= last; n++) queue.push(n);
      cardNumberByWorkspaceQueue.set(workspaceId, queue);
    }

    const allValuesToInsert: {
      publicId: string;
      title: string;
      description: string | null;
      createdBy: string;
      listId: number;
      position: string;
      cardNumber: number;
      importId?: number;
      dueDate: Date | null;
      coverColourCode: string | null;
      coverSize: "normal" | "full";
    }[] = [];

    // Locked in id order so concurrent imports can't deadlock.
    for (const [listId, items] of [...byList].sort(([a], [b]) => a - b)) {
      const [after, before] = await neighbours(tx, listId);
      let position = after;
      const sorted = [...items].sort((a, b) => a.index - b.index);
      for (const it of sorted) {
        position = generateKeyBetween(position, before);
        const queue = cardNumberByWorkspaceQueue.get(it.workspaceId);
        const cardNumber = queue?.shift();
        if (cardNumber === undefined)
          throw new Error(
            `Failed to allocate cardNumber for workspace ${it.workspaceId}`,
          );
        allValuesToInsert.push({
          publicId: it.publicId,
          title: it.title,
          description: it.description,
          createdBy: it.createdBy,
          listId: it.listId,
          position,
          cardNumber,
          importId: it.importId,
          dueDate: it.dueDate ?? null,
          coverColourCode: it.coverColourCode ?? null,
          coverSize: it.coverSize ?? "normal",
        });
      }
    }

    const inserted = await tx
      .insert(cards)
      .values(allValuesToInsert)
      .returning({ id: cards.id, publicId: cards.publicId });

    return inserted;
  });
};

export const createCardLabelRelationship = async (
  db: dbClient,
  cardLabelRelationshipInput: { cardId: number; labelId: number },
) => {
  const [result] = await insertCardLabelsCheckedTx(db, [
    cardLabelRelationshipInput,
  ]);

  return result;
};

export const bulkCreateCardLabelRelationship = async (
  db: dbClient,
  cardLabelRelationshipInput: { cardId: number; labelId: number }[],
) => {
  if (!cardLabelRelationshipInput.length) return undefined;

  const [result] = await insertCardLabelsCheckedTx(
    db,
    cardLabelRelationshipInput,
  );

  return result;
};

export const getCardMemberRelationship = (
  db: dbClient,
  args: { cardId: number; memberId: number },
) => {
  return db.query.cardToWorkspaceMembers.findFirst({
    where: and(
      eq(cardToWorkspaceMembers.cardId, args.cardId),
      eq(cardToWorkspaceMembers.workspaceMemberId, args.memberId),
    ),
  });
};

export const createCardMemberRelationship = async (
  db: dbClient,
  cardMemberRelationshipInput: { cardId: number; memberId: number },
) => {
  const [result] = await db
    .insert(cardToWorkspaceMembers)
    .values({
      cardId: cardMemberRelationshipInput.cardId,
      workspaceMemberId: cardMemberRelationshipInput.memberId,
    })
    .onConflictDoNothing()
    .returning();

  return { success: !!result };
};

export const getWithListAndMembersByPublicId = async (
  db: dbClient,
  cardPublicId: string,
) => {
  const card = await db.query.cards.findFirst({
    columns: {
      id: true,
      publicId: true,
      title: true,
      description: true,
      dueDate: true,
      createdBy: true,
      cardNumber: true,
      listId: true,
      position: true,
      archivedAt: true,
      coverColourCode: true,
      coverSize: true,
    },
    with: {
      coverAttachment: coverAttachmentProjection,
      labels: {
        with: {
          label: {
            columns: {
              publicId: true,
              name: true,
              colourCode: true,
            },
          },
        },
      },
      attachments: {
        columns: {
          publicId: true,
          contentType: true,
          s3Key: true,
          originalFilename: true,
          size: true,
        },
        where: isNull(cardAttachments.deletedAt),
        orderBy: asc(cardAttachments.createdAt),
      },
      checklists: {
        columns: {
          publicId: true,
          name: true,
        },
        where: isNull(checklists.deletedAt),
        orderBy: [asc(checklists.position), asc(checklists.id)],
        with: {
          items: {
            columns: {
              publicId: true,
              title: true,
              completed: true,
            },
            where: isNull(checklistItems.deletedAt),
            orderBy: [asc(checklistItems.position), asc(checklistItems.id)],
          },
        },
      },
      list: {
        columns: {
          publicId: true,
          name: true,
        },
        with: {
          board: {
            columns: {
              publicId: true,
              name: true,
            },
            with: {
              labels: {
                columns: {
                  publicId: true,
                  colourCode: true,
                  name: true,
                },
                where: isNull(labels.deletedAt),
              },
              lists: {
                columns: {
                  publicId: true,
                  name: true,
                },
                where: isNull(lists.deletedAt),
                orderBy: [asc(lists.position), asc(lists.id)],
              },
              workspace: {
                columns: {
                  publicId: true,
                  cardPrefix: true,
                },
              },
            },
          },
        },
        // https://github.com/drizzle-team/drizzle-orm/issues/2903
        // where: isNull(lists.deletedAt),
      },
      members: {
        with: {
          member: {
            columns: {
              publicId: true,
              email: true,
              status: true,
            },
            with: {
              user: {
                columns: {
                  id: true,
                  name: true,
                },
              },
            },
            // https://github.com/drizzle-team/drizzle-orm/issues/2903
            // where: isNull(workspaceMembers.deletedAt),
          },
        },
      },
    },
    where: and(eq(cards.publicId, cardPublicId), isNull(cards.deletedAt)),
  });

  if (!card) return null;

  const { listId, position, ...rest } = card;
  const [above] = await db
    .select({ count: count() })
    .from(cards)
    .where(
      and(
        eq(cards.listId, listId),
        activeCard,
        position ? lt(cards.position, position) : isNotNull(cards.position),
      ),
    );

  const formattedResult = {
    ...rest,
    coverAttachment: resolveCoverAttachment(card),
    index: above?.count ?? 0,
    checklists: card.checklists.map((checklist, index) => ({
      ...checklist,
      index,
      items: checklist.items.map((item, index) => ({ ...item, index })),
    })),
    labels: card.labels.map((label) => label.label),
    members: card.members.map((member) => member.member),
  };

  return formattedResult;
};

export const reorder = async (
  db: dbClient,
  args: {
    newListId: number | undefined;
    slot: Slot;
    cardId: number;
  },
) => {
  return db.transaction(async (tx) => {
    const card = await tx.query.cards.findFirst({
      columns: { id: true, listId: true },
      where: and(eq(cards.id, args.cardId), activeCard),
    });

    if (!card) throw new Error(`Card not found for ID ${args.cardId}`);

    const listId = args.newListId ?? card.listId;

    if (args.newListId) {
      const list = await tx.query.lists.findFirst({
        columns: { id: true },
        where: and(eq(lists.id, args.newListId), isNull(lists.deletedAt)),
      });

      if (!list) throw new Error(`List not found for ID ${args.newListId}`);
    }

    await tx
      .update(cards)
      .set({
        listId,
        position: generateKeyBetween(
          ...(await neighbours(tx, listId, args.slot, card.id)),
        ),
      })
      .where(eq(cards.id, card.id));

    const updatedCard = await tx.query.cards.findFirst({
      columns: {
        id: true,
        publicId: true,
        title: true,
        description: true,
        dueDate: true,
      },
      where: eq(cards.id, card.id),
    });

    return updatedCard;
  });
};

export const softDelete = async (
  db: dbClient,
  args: {
    cardId: number;
    deletedAt: Date;
    deletedBy: string;
  },
) => {
  return db.transaction(async (tx) => {
    const [result] = await tx
      .update(cards)
      .set({ deletedAt: args.deletedAt, deletedBy: args.deletedBy })
      .where(and(eq(cards.id, args.cardId), isNull(cards.deletedAt)))
      .returning({ id: cards.id });

    if (!result)
      throw new Error(`Unable to soft delete card ID ${args.cardId}`);

    return result;
  });
};

export const archive = async (
  db: dbClient,
  args: { cardId: number; archivedAt: Date; archivedBy: string },
) => {
  return db.transaction(async (tx) => {
    const [result] = await tx
      .update(cards)
      .set({ archivedAt: args.archivedAt, archivedBy: args.archivedBy })
      .where(and(eq(cards.id, args.cardId), activeCard))
      .returning({ id: cards.id });

    return !!result;
  });
};

// Goes back to its own list, or the board's first list if that was deleted.
export const unarchive = async (
  db: dbClient,
  args: { cardId: number; boardId: number; listPublicId: string },
) => {
  return db.transaction(async (tx) => {
    const [list] = await tx
      .select({ id: lists.id, publicId: lists.publicId, name: lists.name })
      .from(lists)
      .where(and(eq(lists.boardId, args.boardId), isNull(lists.deletedAt)))
      .orderBy(
        desc(eq(lists.publicId, args.listPublicId)),
        asc(lists.position),
        asc(lists.id),
      )
      .limit(1)
      .for("update");

    if (!list) return null;

    const position = generateKeyBetween(...(await neighbours(tx, list.id)));

    const [card] = await tx
      .update(cards)
      .set({
        archivedAt: null,
        archivedBy: null,
        listId: list.id,
        position,
      })
      .where(
        and(
          eq(cards.id, args.cardId),
          isNull(cards.deletedAt),
          isNotNull(cards.archivedAt),
        ),
      )
      .returning({ id: cards.id });

    return card ? list : null;
  });
};

export const getArchivedByBoardId = async (
  db: dbClient,
  boardId: number,
  args: { limit: number; search?: string; cursor?: string },
) => {
  const onBoard = inArray(
    cards.listId,
    db.select({ id: lists.id }).from(lists).where(eq(lists.boardId, boardId)),
  );
  const rows = await db.query.cards.findMany({
    columns: {
      id: true,
      publicId: true,
      title: true,
      cardNumber: true,
      createdBy: true,
      archivedAt: true,
      coverColourCode: true,
      coverSize: true,
    },
    with: {
      coverAttachment: coverAttachmentProjection,
      archivedBy: { columns: { name: true } },
      labels: {
        with: {
          label: { columns: { publicId: true, name: true, colourCode: true } },
        },
      },
      list: { columns: { publicId: true, name: true } },
    },
    where: and(
      isNull(cards.deletedAt),
      isNotNull(cards.archivedAt),
      onBoard,
      args.search ? ilike(cards.title, `%${args.search}%`) : undefined,
      await afterCursor(
        db,
        {
          table: cards,
          sort: cards.archivedAt,
          publicId: cards.publicId,
          scope: and(isNull(cards.deletedAt), onBoard),
          order: "desc",
        },
        args.cursor,
      ),
    ),
    orderBy: [desc(cards.archivedAt), desc(cards.publicId)],
    limit: args.limit + 1,
  });

  const { items, nextCursor } = toPage(rows, args.limit);
  return {
    results: items.flatMap(({ id, archivedAt, ...card }) =>
      archivedAt
        ? {
            ...card,
            archivedAt,
            coverAttachment: resolveCoverAttachment({ id, ...card }),
            labels: card.labels.map(({ label }) => label),
          }
        : [],
    ),
    nextCursor,
  };
};

export const softDeleteAllByListIds = async (
  db: dbClient,
  args: {
    listIds: number[];
    deletedAt: Date;
    deletedBy: string;
    keepArchived?: boolean;
  },
) => {
  const updatedCards = await db
    .update(cards)
    .set({ deletedAt: args.deletedAt, deletedBy: args.deletedBy })
    .where(
      and(
        inArray(cards.listId, args.listIds),
        args.keepArchived ? activeCard : isNull(cards.deletedAt),
      ),
    )
    .returning({
      id: cards.id,
    });

  return updatedCards;
};

export const getAssignees = (db: dbClient, cardId: number) => {
  return db
    .select({ id: workspaceMembers.id, role: workspaceMembers.role })
    .from(cardToWorkspaceMembers)
    .innerJoin(
      workspaceMembers,
      eq(workspaceMembers.id, cardToWorkspaceMembers.workspaceMemberId),
    )
    .where(eq(cardToWorkspaceMembers.cardId, cardId));
};

export const hardDeleteCardMemberRelationship = async (
  db: dbClient,
  args: { cardId: number; memberId: number },
) => {
  const [result] = await db
    .delete(cardToWorkspaceMembers)
    .where(
      and(
        eq(cardToWorkspaceMembers.cardId, args.cardId),
        eq(cardToWorkspaceMembers.workspaceMemberId, args.memberId),
      ),
    )
    .returning();

  return { success: !!result };
};

export const hardDeleteCardLabelRelationship = async (
  db: dbClient,
  args: { cardId: number; labelId: number },
) => {
  const [result] = await db
    .delete(cardsToLabels)
    .where(
      and(
        eq(cardsToLabels.cardId, args.cardId),
        eq(cardsToLabels.labelId, args.labelId),
      ),
    )
    .returning();

  return result;
};

export const hardDeleteAllCardLabelRelationships = async (
  db: dbClient,
  labelId: number,
) => {
  const [result] = await db
    .delete(cardsToLabels)
    .where(eq(cardsToLabels.labelId, labelId))
    .returning();

  return result;
};

export const getWorkspaceAndCardIdByCardPublicId = async (
  db: dbClient,
  cardPublicId: string,
) => {
  const result = await db.query.cards.findFirst({
    columns: { id: true, createdBy: true, archivedAt: true },
    where: and(eq(cards.publicId, cardPublicId), isNull(cards.deletedAt)),
    with: {
      list: {
        columns: { name: true, publicId: true, boardId: true },
        with: {
          board: {
            columns: {
              publicId: true,
              workspaceId: true,
              visibility: true,
              name: true,
              type: true,
            },
          },
        },
      },
    },
  });

  return result
    ? {
        id: result.id,
        createdBy: result.createdBy,
        archivedAt: result.archivedAt,
        workspaceId: result.list.board.workspaceId,
        workspaceVisibility: result.list.board.visibility,
        listPublicId: result.list.publicId,
        listName: result.list.name,
        boardId: result.list.boardId,
        boardType: result.list.board.type,
        boardPublicId: result.list.board.publicId,
        boardName: result.list.board.name,
      }
    : null;
};
