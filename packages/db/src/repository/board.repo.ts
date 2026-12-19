import {
  and,
  asc,
  count,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";

import type { dbClient } from "@kan/db/client";
import type { BoardVisibilityStatus } from "@kan/db/schema";
import {
  boardMembers,
  boards,
  boardsToBoardLabels,
  cardActivities,
  cardAttachments,
  cards,
  cardsToLabels,
  cardToWorkspaceMembers,
  checklistItems,
  checklists,
  comments,
  labels,
  lists,
  userBoardFavorites,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import { generateUID, normalizeDescription } from "@kan/shared/utils";

import * as boardMemberRepo from "./boardMember.repo";
import { activeCard } from "./card.repo";

export const getCount = async (db: dbClient) => {
  const result = await db
    .select({ count: count() })
    .from(boards)
    .where(isNull(boards.deletedAt));

  return result[0]?.count ?? 0;
};

export const getAllByWorkspaceId = async (
  db: dbClient,
  workspaceId: number,
  userId: string,
  opts?: {
    type?: "regular" | "template";
    archived?: boolean;
    isWorkspaceAdmin?: boolean;
  },
) => {
  // Templates stay visible to the whole workspace; regular boards (public
  // or private) are scoped to explicit board membership unless the user is
  // a workspace admin. Public only means "viewable via the share link".
  const memberBoardIds = opts?.isWorkspaceAdmin
    ? undefined
    : await boardMemberRepo.getMemberBoardIds(db, { workspaceId, userId });

  const boardsData = await db.query.boards.findMany({
    columns: {
      publicId: true,
      name: true,
      backgroundColourCode: true,
      backgroundImageKey: true,
    },
    with: {
      userFavorites: {
        where: eq(userBoardFavorites.userId, userId),
        columns: {
          userId: true,
        },
      },
      lists: {
        columns: {
          publicId: true,
          name: true,
        },
        where: isNull(lists.deletedAt),
        orderBy: [asc(lists.position), asc(lists.id)],
      },
      labels: {
        columns: {
          publicId: true,
          name: true,
          colourCode: true,
        },
        where: isNull(labels.deletedAt),
      },
      boardLabels: {
        columns: {},
        with: {
          boardLabel: {
            columns: { publicId: true, name: true, colourCode: true },
          },
        },
      },
    },
    where: and(
      eq(boards.workspaceId, workspaceId),
      isNull(boards.deletedAt),
      opts?.type ? eq(boards.type, opts.type) : undefined,
      opts?.archived !== undefined
        ? eq(boards.isArchived, opts.archived)
        : undefined,
      memberBoardIds
        ? or(eq(boards.type, "template"), inArray(boards.id, memberBoardIds))
        : undefined,
    ),
  });

  return boardsData
    .map((board) => ({
      ...board,
      lists: withIndex(board.lists),
      favorite: board.userFavorites.length > 0,
      userFavorites: undefined,
      boardLabels: board.boardLabels
        .map(({ boardLabel }) => boardLabel)
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => {
      if (a.favorite && !b.favorite) return -1;
      if (!a.favorite && b.favorite) return 1;
      return a.name.localeCompare(b.name);
    });
};

export const getIdByPublicId = async (db: dbClient, boardPublicId: string) => {
  const board = await db.query.boards.findFirst({
    columns: {
      id: true,
      type: true,
      isArchived: true,
    },
    where: eq(boards.publicId, boardPublicId),
  });

  return board;
};

interface DueDateFilter {
  startDate?: Date;
  endDate?: Date;
  hasNoDueDate?: boolean;
}

const buildDueDateWhere = (filters: DueDateFilter[]) => {
  if (!filters.length) return undefined;

  const clauses = filters
    .map((filter) => {
      const conditions: ReturnType<typeof and>[] = [];

      if (filter.hasNoDueDate) {
        conditions.push(isNull(cards.dueDate));
      } else {
        conditions.push(isNotNull(cards.dueDate));

        if (filter.startDate)
          conditions.push(gte(cards.dueDate, filter.startDate));

        if (filter.endDate) conditions.push(lt(cards.dueDate, filter.endDate));
      }

      return conditions.length > 0 ? and(...conditions) : undefined;
    })
    .filter((clause): clause is NonNullable<typeof clause> => !!clause);

  if (!clauses.length) return undefined;

  return or(...clauses);
};

// Returns undefined when neither filter is set. An empty array means the
// filter was set but no card matches, so the board must show no cards.
async function cardPublicIdsMatchingLabelsOrMembers(
  db: dbClient,
  filters: { labels: string[]; members: string[] },
): Promise<string[] | undefined> {
  if (!filters.labels.length && !filters.members.length) return undefined;

  const filteredCards = await db
    .selectDistinct({ publicId: cards.publicId })
    .from(cards)
    .leftJoin(cardsToLabels, eq(cards.id, cardsToLabels.cardId))
    .leftJoin(labels, eq(cardsToLabels.labelId, labels.id))
    .leftJoin(
      cardToWorkspaceMembers,
      eq(cards.id, cardToWorkspaceMembers.cardId),
    )
    .leftJoin(
      workspaceMembers,
      eq(cardToWorkspaceMembers.workspaceMemberId, workspaceMembers.id),
    )
    .where(
      and(
        isNull(cards.deletedAt),
        or(
          filters.labels.length > 0
            ? inArray(labels.publicId, filters.labels)
            : undefined,
          filters.members.length > 0
            ? inArray(workspaceMembers.publicId, filters.members)
            : undefined,
        ),
      ),
    );

  return filteredCards.map((card) => card.publicId);
}

const cardPublicIdWhere = (cardIds: string[] | undefined) => {
  if (!cardIds) return undefined;
  return cardIds.length > 0 ? inArray(cards.publicId, cardIds) : sql`false`;
};

const withIndex = <T extends object>(rows: T[]) =>
  rows.map((row, index) => ({ ...row, index }));

// Filters hide cards, so a card's place in the response isn't its place in the list.
async function listIndexes(
  db: dbClient,
  boardLists: { cards: { listId: number }[] }[],
  filters: { labels: string[]; members: string[]; dueDate: unknown[] },
) {
  const listIds = [
    ...new Set(boardLists.flatMap((list) => list.cards.map((c) => c.listId))),
  ];
  if (
    !listIds.length ||
    !(filters.labels.length || filters.members.length || filters.dueDate.length)
  )
    return new Map<string, number>();

  const rows = await db
    .select({
      publicId: cards.publicId,
      index: sql<number>`(row_number() over (partition by ${cards.listId} order by ${cards.position}, ${cards.id}) - 1)::int`,
    })
    .from(cards)
    .where(and(inArray(cards.listId, listIds), activeCard));
  return new Map(rows.map((row) => [row.publicId, row.index]));
}

export const getByPublicId = async (
  db: dbClient,
  boardPublicId: string,
  userId: string,
  filters: {
    members: string[];
    labels: string[];
    lists: string[];
    dueDate: DueDateFilter[];
    type: "regular" | "template" | undefined;
    cardView?: "full" | "summary";
  },
) => {
  const includeCardDetails = filters.cardView !== "summary";

  const assignedMembers = await db
    .selectDistinct({ publicId: workspaceMembers.publicId })
    .from(cardToWorkspaceMembers)
    .innerJoin(cards, eq(cardToWorkspaceMembers.cardId, cards.id))
    .innerJoin(lists, eq(cards.listId, lists.id))
    .innerJoin(boards, eq(lists.boardId, boards.id))
    .innerJoin(
      workspaceMembers,
      eq(cardToWorkspaceMembers.workspaceMemberId, workspaceMembers.id),
    )
    .where(
      and(
        eq(boards.publicId, boardPublicId),
        isNull(boards.deletedAt),
        isNull(lists.deletedAt),
        activeCard,
        isNull(workspaceMembers.deletedAt),
      ),
    );

  const cardIds = await cardPublicIdsMatchingLabelsOrMembers(db, filters);

  const board = await db.query.boards.findFirst({
    columns: {
      publicId: true,
      name: true,
      slug: true,
      visibility: true,
      isArchived: true,
      backgroundColourCode: true,
      backgroundImageKey: true,
    },
    with: {
      userFavorites: {
        where: eq(userBoardFavorites.userId, userId),
        columns: {
          userId: true,
        },
      },
      workspace: {
        columns: {
          publicId: true,
          cardPrefix: true,
        },
        with: {
          members: {
            columns: {
              id: true,
              publicId: true,
              email: true,
              status: true,
              role: true,
            },
            with: {
              user: {
                columns: {
                  id: true,
                  name: true,
                  email: true,
                  image: true,
                },
              },
            },
            where: isNull(workspaceMembers.deletedAt),
          },
        },
      },
      labels: {
        columns: {
          publicId: true,
          name: true,
          colourCode: true,
        },
        where: isNull(labels.deletedAt),
      },
      lists: {
        columns: {
          publicId: true,
          name: true,
          boardId: true,
        },
        with: {
          cards: {
            columns: {
              id: true,
              publicId: true,
              title: true,
              description: includeCardDetails,
              listId: true,
              dueDate: true,
              cardNumber: true,
            },
            with: {
              labels: {
                with: { label: { columns: { publicId: true } } },
              },
              members: {
                with: {
                  member: {
                    columns: {
                      publicId: true,
                      email: true,
                      deletedAt: true,
                      status: true,
                    },
                    with: {
                      user: {
                        columns: {
                          id: true,
                          name: true,
                          email: true,
                          image: true,
                        },
                      },
                    },
                  },
                },
              },
              ...(includeCardDetails && {
                attachments: {
                  columns: {
                    publicId: true,
                  },
                  where: isNull(cardAttachments.deletedAt),
                  orderBy: asc(cardAttachments.createdAt),
                },
              }),
              ...(includeCardDetails && {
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
                      orderBy: [
                        asc(checklistItems.position),
                        asc(checklistItems.id),
                      ],
                    },
                  },
                },
              }),
              ...(includeCardDetails && {
                comments: {
                  columns: {
                    publicId: true,
                  },
                  where: isNull(comments.deletedAt),
                  limit: 1,
                },
              }),
            },
            where: and(
              cardPublicIdWhere(cardIds),
              activeCard,
              buildDueDateWhere(filters.dueDate),
            ),
            orderBy: [asc(cards.position), asc(cards.id)],
          },
        },
        where: and(
          isNull(lists.deletedAt),
          filters.lists.length > 0
            ? inArray(lists.publicId, filters.lists)
            : undefined,
        ),
        orderBy: [asc(lists.position), asc(lists.id)],
      },
      allLists: {
        columns: {
          publicId: true,
          name: true,
        },
        where: isNull(lists.deletedAt),
        orderBy: [asc(lists.position), asc(lists.id)],
      },
    },
    where: and(
      eq(boards.publicId, boardPublicId),
      isNull(boards.deletedAt),
      eq(boards.type, filters.type ?? "regular"),
    ),
  });

  if (!board) return null;

  const summaryByCardId = new Map<
    number,
    {
      hasDescription: boolean;
      attachmentCount: number;
      hasComments: boolean;
      checklistItemCount: number;
      completedChecklistItemCount: number;
    }
  >();

  if (!includeCardDetails) {
    const ids = board.lists.flatMap((list) =>
      list.cards.map((card) => card.id),
    );

    if (ids.length > 0) {
      const [descriptions, attachments, cardComments, items, completedItems] =
        await Promise.all([
          db
            .select({ id: cards.id })
            .from(cards)
            .where(and(inArray(cards.id, ids), isNotNull(cards.description))),
          db
            .select({ cardId: cardAttachments.cardId, count: count() })
            .from(cardAttachments)
            .where(
              and(
                inArray(cardAttachments.cardId, ids),
                isNull(cardAttachments.deletedAt),
              ),
            )
            .groupBy(cardAttachments.cardId),
          db
            .select({ cardId: comments.cardId, count: count() })
            .from(comments)
            .where(
              and(inArray(comments.cardId, ids), isNull(comments.deletedAt)),
            )
            .groupBy(comments.cardId),
          db
            .select({ cardId: checklists.cardId, count: count() })
            .from(checklistItems)
            .innerJoin(
              checklists,
              eq(checklistItems.checklistId, checklists.id),
            )
            .where(
              and(
                inArray(checklists.cardId, ids),
                isNull(checklists.deletedAt),
                isNull(checklistItems.deletedAt),
              ),
            )
            .groupBy(checklists.cardId),
          db
            .select({ cardId: checklists.cardId, count: count() })
            .from(checklistItems)
            .innerJoin(
              checklists,
              eq(checklistItems.checklistId, checklists.id),
            )
            .where(
              and(
                inArray(checklists.cardId, ids),
                isNull(checklists.deletedAt),
                isNull(checklistItems.deletedAt),
                eq(checklistItems.completed, true),
              ),
            )
            .groupBy(checklists.cardId),
        ]);

      const attachmentCounts = new Map(
        attachments.map(({ cardId, count }) => [cardId, count]),
      );
      const commentCounts = new Map(
        cardComments.map(({ cardId, count }) => [cardId, count]),
      );
      const itemCounts = new Map(
        items.map(({ cardId, count }) => [cardId, count]),
      );
      const completedItemCounts = new Map(
        completedItems.map(({ cardId, count }) => [cardId, count]),
      );

      const cardsWithDescription = new Set(descriptions.map(({ id }) => id));
      for (const id of ids) {
        summaryByCardId.set(id, {
          hasDescription: cardsWithDescription.has(id),
          attachmentCount: attachmentCounts.get(id) ?? 0,
          hasComments: (commentCounts.get(id) ?? 0) > 0,
          checklistItemCount: itemCounts.get(id) ?? 0,
          completedChecklistItemCount: completedItemCounts.get(id) ?? 0,
        });
      }
    }
  }

  const indexes = await listIndexes(db, board.lists, filters);

  const cardMembers = new Map(
    board.lists
      .flatMap((list) => list.cards.flatMap((card) => card.members))
      .map(({ member }) => member)
      .filter((member) => member.deletedAt === null)
      .map(({ deletedAt: _deletedAt, ...member }) => [member.publicId, member]),
  );

  const formattedResult = {
    ...board,
    members: [...cardMembers.values()],
    assignedMemberPublicIds: assignedMembers.map((member) => member.publicId),
    favorite: board.userFavorites.length > 0,
    userFavorites: undefined,
    lists: board.lists.map((list) => ({
      ...list,
      index: board.allLists.findIndex((l) => l.publicId === list.publicId),
      cards: list.cards.map((card, index) => {
        const {
          id: _id,
          labels: cardLabels,
          members: cardMembersOnCard,
          ...cardWithoutId
        } = card;
        return {
          ...cardWithoutId,
          index: indexes.get(card.publicId) ?? index,
          ...(filters.cardView === "summary" && {
            summary: summaryByCardId.get(card.id),
          }),
          description: includeCardDetails
            ? ((card as { description?: string | null }).description ?? null)
            : null,
          attachments: includeCardDetails ? card.attachments : [],
          checklists: includeCardDetails
            ? withIndex(card.checklists).map((checklist) => ({
                ...checklist,
                items: withIndex("items" in checklist ? checklist.items : []),
              }))
            : [],
          comments: includeCardDetails ? card.comments : [],
          labelPublicIds: cardLabels.map(({ label }) => label.publicId),
          memberPublicIds: cardMembersOnCard
            .filter(({ member }) => member.deletedAt === null)
            .map(({ member }) => member.publicId),
        };
      }),
    })),
  };

  return formattedResult;
};

export const getBySlug = async (
  db: dbClient,
  boardSlug: string,
  workspaceId: number,
  filters: {
    members: string[];
    labels: string[];
    lists: string[];
    dueDate: DueDateFilter[];
  },
) => {
  const cardIds = await cardPublicIdsMatchingLabelsOrMembers(db, filters);

  const board = await db.query.boards.findFirst({
    columns: {
      publicId: true,
      name: true,
      slug: true,
      visibility: true,
      backgroundColourCode: true,
      backgroundImageKey: true,
    },
    with: {
      workspace: {
        columns: {
          publicId: true,
          name: true,
          slug: true,
          cardPrefix: true,
        },
      },
      labels: {
        columns: {
          publicId: true,
          name: true,
          colourCode: true,
        },
        where: isNull(labels.deletedAt),
      },
      lists: {
        columns: {
          publicId: true,
          name: true,
          boardId: true,
        },
        with: {
          cards: {
            columns: {
              publicId: true,
              title: true,
              description: true,
              listId: true,
              dueDate: true,
              cardNumber: true,
            },
            with: {
              labels: {
                with: { label: { columns: { publicId: true } } },
              },
              attachments: {
                columns: {
                  publicId: true,
                },
                where: isNull(cardAttachments.deletedAt),
                orderBy: asc(cardAttachments.createdAt),
              },
              comments: {
                columns: {
                  publicId: true,
                },
                where: isNull(comments.deletedAt),
                limit: 1,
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
                    orderBy: [
                      asc(checklistItems.position),
                      asc(checklistItems.id),
                    ],
                  },
                },
              },
            },
            where: and(
              cardPublicIdWhere(cardIds),
              activeCard,
              buildDueDateWhere(filters.dueDate),
            ),
            orderBy: [asc(cards.position), asc(cards.id)],
          },
        },
        where: and(
          isNull(lists.deletedAt),
          filters.lists.length > 0
            ? inArray(lists.publicId, filters.lists)
            : undefined,
        ),
        orderBy: [asc(lists.position), asc(lists.id)],
      },
      allLists: {
        columns: {
          publicId: true,
          name: true,
        },
        where: isNull(lists.deletedAt),
        orderBy: [asc(lists.position), asc(lists.id)],
      },
    },
    where: and(
      eq(boards.slug, boardSlug),
      eq(boards.workspaceId, workspaceId),
      isNull(boards.deletedAt),
      eq(boards.visibility, "public"),
    ),
  });

  if (!board) return null;

  const indexes = await listIndexes(db, board.lists, filters);

  const formattedResult = {
    ...board,
    lists: board.lists.map((list) => ({
      ...list,
      index: board.allLists.findIndex((l) => l.publicId === list.publicId),
      cards: list.cards.map(({ labels: cardLabels, ...card }, index) => ({
        ...card,
        index: indexes.get(card.publicId) ?? index,
        checklists: withIndex(card.checklists).map((checklist) => ({
          ...checklist,
          items: withIndex(checklist.items),
        })),
        labelPublicIds: cardLabels.map(({ label }) => label.publicId),
      })),
    })),
  };

  return formattedResult;
};

export const getBackgroundsByPublicIds = async (
  db: dbClient,
  boardPublicIds: string[],
) => {
  if (boardPublicIds.length === 0) return [];

  return db
    .select({
      id: boards.id,
      type: boards.type,
      publicId: boards.publicId,
      workspaceId: boards.workspaceId,
      visibility: boards.visibility,
      backgroundImageKey: boards.backgroundImageKey,
    })
    .from(boards)
    .innerJoin(workspaces, eq(workspaces.id, boards.workspaceId))
    .where(
      and(
        inArray(boards.publicId, boardPublicIds),
        isNull(boards.deletedAt),
        isNull(workspaces.deletedAt),
      ),
    );
};

export const getWithListIdsByPublicId = (
  db: dbClient,
  boardPublicId: string,
) => {
  return db.query.boards.findFirst({
    columns: {
      id: true,
      workspaceId: true,
      createdBy: true,
      type: true,
    },
    with: {
      lists: {
        columns: {
          id: true,
        },
      },
    },
    where: eq(boards.publicId, boardPublicId),
  });
};

type BoardBackgroundInput =
  | { kind: "colour"; colourCode: string }
  | { kind: "image"; imageKey: string }
  | null;

const backgroundValues = (background: BoardBackgroundInput) => ({
  backgroundColourCode:
    background?.kind === "colour" ? background.colourCode : null,
  backgroundImageKey: background?.kind === "image" ? background.imageKey : null,
});

export const create = async (
  db: dbClient,
  boardInput: {
    publicId?: string;
    name: string;
    createdBy: string;
    workspaceId: number;
    importId?: number;
    slug: string;
    type?: "regular" | "template";
    sourceBoardId?: number;
    background?: BoardBackgroundInput;
  },
) => {
  return db.transaction(async (tx) => {
    const type = boardInput.type ?? "regular";

    const [result] = await tx
      .insert(boards)
      .values({
        publicId: boardInput.publicId ?? generateUID(),
        name: boardInput.name,
        createdBy: boardInput.createdBy,
        workspaceId: boardInput.workspaceId,
        importId: boardInput.importId,
        slug: boardInput.slug,
        type,
        sourceBoardId: boardInput.sourceBoardId,
        ...backgroundValues(boardInput.background ?? null),
      })
      .returning({
        id: boards.id,
        publicId: boards.publicId,
        name: boards.name,
      });

    if (result && type === "regular") {
      await boardMemberRepo.addCreatorAsAdmin(tx, {
        boardId: result.id,
        workspaceId: boardInput.workspaceId,
        userId: boardInput.createdBy,
      });
    }

    return result;
  });
};

export const update = async (
  db: dbClient,
  boardInput: {
    name: string | undefined;
    slug: string | undefined;
    visibility: BoardVisibilityStatus | undefined;
    boardPublicId: string;
    isArchived?: boolean;
  },
) => {
  const [result] = await db
    .update(boards)
    .set({
      name: boardInput.name,
      slug: boardInput.slug,
      visibility: boardInput.visibility,
      updatedAt: new Date(),
      ...(boardInput.isArchived !== undefined && {
        isArchived: boardInput.isArchived,
      }),
    })
    .where(eq(boards.publicId, boardInput.boardPublicId))
    .returning({
      publicId: boards.publicId,
      name: boards.name,
    });

  return result;
};

export const replaceBackground = (
  db: dbClient,
  args: { boardPublicId: string; background: BoardBackgroundInput },
) =>
  db.transaction(async (tx) => {
    const [board] = await tx
      .select({
        id: boards.id,
        publicId: boards.publicId,
        backgroundColourCode: boards.backgroundColourCode,
        backgroundImageKey: boards.backgroundImageKey,
      })
      .from(boards)
      .where(
        and(eq(boards.publicId, args.boardPublicId), isNull(boards.deletedAt)),
      )
      .for("update");

    if (!board) return undefined;

    const next = backgroundValues(args.background);
    const imageChanged = board.backgroundImageKey !== next.backgroundImageKey;
    if (
      imageChanged ||
      board.backgroundColourCode !== next.backgroundColourCode
    ) {
      await tx
        .update(boards)
        .set({ ...next, updatedAt: new Date() })
        .where(eq(boards.id, board.id));
    }

    return {
      id: board.id,
      publicId: board.publicId,
      previousImageKey: imageChanged ? board.backgroundImageKey : null,
    };
  });

export const softDelete = async (
  db: dbClient,
  args: {
    boardId: number;
    deletedAt: Date;
    deletedBy: string;
  },
) => {
  const [result] = await db
    .update(boards)
    .set({ deletedAt: args.deletedAt, deletedBy: args.deletedBy })
    .where(and(eq(boards.id, args.boardId), isNull(boards.deletedAt)))
    .returning({
      publicId: boards.publicId,
      name: boards.name,
    });

  return result;
};

export const hardDelete = async (db: dbClient, workspaceId: number) => {
  const [result] = await db
    .delete(boards)
    .where(eq(boards.workspaceId, workspaceId))
    .returning({
      publicId: boards.publicId,
      name: boards.name,
    });

  return result;
};

export const isSlugUnique = async (
  db: dbClient,
  args: { slug: string; workspaceId: number },
) => {
  const result = await db.query.boards.findFirst({
    columns: {
      slug: true,
    },
    where: and(
      eq(boards.slug, args.slug),
      eq(boards.workspaceId, args.workspaceId),
      isNull(boards.deletedAt),
    ),
  });

  return result === undefined;
};

export const getWorkspaceAndBoardIdByBoardPublicId = async (
  db: dbClient,
  boardPublicId: string,
) => {
  const result = await db.query.boards.findFirst({
    columns: {
      id: true,
      workspaceId: true,
      createdBy: true,
      type: true,
      visibility: true,
      deletedAt: true,
    },
    where: eq(boards.publicId, boardPublicId),
  });

  return result;
};

export const getSummaryByPublicId = (db: dbClient, boardPublicId: string) =>
  db.query.boards.findFirst({
    columns: {
      publicId: true,
      name: true,
      slug: true,
      visibility: true,
      isArchived: true,
      backgroundColourCode: true,
      backgroundImageKey: true,
    },
    where: and(eq(boards.publicId, boardPublicId), isNull(boards.deletedAt)),
  });

export const getBoardForMove = async (db: dbClient, boardPublicId: string) => {
  return db.query.boards.findFirst({
    columns: {
      id: true,
      name: true,
      slug: true,
      type: true,
      isArchived: true,
      workspaceId: true,
      createdBy: true,
    },
    where: and(eq(boards.publicId, boardPublicId), isNull(boards.deletedAt)),
  });
};

export const isBoardSlugAvailable = async (
  db: dbClient,
  boardSlug: string,
  workspaceId: number,
) => {
  const result = await db.query.boards.findFirst({
    columns: {
      id: true,
    },
    where: and(
      eq(boards.slug, boardSlug),
      eq(boards.workspaceId, workspaceId),
      isNull(boards.deletedAt),
    ),
  });

  return result === undefined;
};

export const createFromSnapshot = async (
  db: dbClient,
  args: {
    source: {
      name: string;
      labels: { publicId: string; name: string; colourCode: string | null }[];
      lists: {
        name: string;
        index: number;
        cards: {
          title: string;
          description: string | null;
          index: number;
          labelPublicIds: string[];
          checklists?: {
            publicId: string;
            name: string;
            index: number;
            items: {
              publicId: string;
              title: string;
              completed: boolean;
              index: number;
            }[];
          }[];
        }[];
      }[];
    };
    workspaceId: number;
    createdBy: string;
    publicId?: string;
    backgroundColourCode?: string | null;
    backgroundImageKey?: string | null;
    slug: string;
    name?: string;
    type: "regular" | "template";
    sourceBoardId?: number;
  },
) => {
  return db.transaction(async (tx) => {
    const [newBoard] = await tx
      .insert(boards)
      .values({
        publicId: args.publicId ?? generateUID(),
        name: args.name ?? args.source.name,
        slug: args.slug,
        createdBy: args.createdBy,
        workspaceId: args.workspaceId,
        type: args.type,
        sourceBoardId: args.sourceBoardId,
        backgroundColourCode: args.backgroundColourCode,
        backgroundImageKey: args.backgroundImageKey,
      })
      .returning({
        id: boards.id,
        publicId: boards.publicId,
        name: boards.name,
      });

    if (!newBoard) throw new Error("Failed to create board");

    if (args.type === "regular") {
      await boardMemberRepo.addCreatorAsAdmin(tx, {
        boardId: newBoard.id,
        workspaceId: args.workspaceId,
        userId: args.createdBy,
      });
    }

    const srcLabels = args.source.labels;
    const labelMap = new Map<string, number>();

    if (srcLabels.length) {
      const inserted = await tx
        .insert(labels)
        .values(
          srcLabels.map((l) => ({
            publicId: generateUID(),
            name: l.name,
            colourCode: l.colourCode ?? null,
            createdBy: args.createdBy,
            boardId: newBoard.id,
          })),
        )
        .returning({ id: labels.id });

      for (let i = 0; i < srcLabels.length; i++) {
        const src = srcLabels[i];

        if (!src) throw new Error("Source label not found");

        const created = inserted[i];
        if (created) labelMap.set(src.publicId, created.id);
      }
    }

    const srcLists = [...args.source.lists].sort((a, b) => a.index - b.index);
    const listIds = new Map<(typeof srcLists)[number], number>();
    let listPosition: string | null = null;
    for (const list of srcLists) {
      listPosition = generateKeyBetween(listPosition, null);
      const [created] = await tx
        .insert(lists)
        .values({
          publicId: generateUID(),
          name: list.name,
          createdBy: args.createdBy,
          boardId: newBoard.id,
          position: listPosition,
        })
        .returning({ id: lists.id });
      if (created) listIds.set(list, created.id);
    }

    for (const list of srcLists) {
      const newListId = listIds.get(list);
      if (!newListId) continue;
      const sortedCards = [...list.cards].sort((a, b) => a.index - b.index);
      let position: string | null = null;

      for (const card of sortedCards) {
        position = generateKeyBetween(position, null);
        const [createdCard] = await tx
          .insert(cards)
          .values({
            publicId: generateUID(),
            title: card.title,
            description: normalizeDescription(card.description),
            createdBy: args.createdBy,
            listId: newListId,
            position,
          })
          .returning({ id: cards.id });

        if (!createdCard) throw new Error("Failed to create card");

        await tx.insert(cardActivities).values({
          publicId: generateUID(),
          type: "card.created",
          cardId: createdCard.id,
          createdBy: args.createdBy,
          sourceBoardId: args.sourceBoardId,
        });

        if (card.labelPublicIds.length) {
          const cardLabels: { cardId: number; labelId: number }[] = [];
          for (const labelPublicId of card.labelPublicIds) {
            const newLabelId = labelMap.get(labelPublicId);
            if (newLabelId)
              cardLabels.push({ cardId: createdCard.id, labelId: newLabelId });
          }
          if (cardLabels.length) {
            await tx.insert(cardsToLabels).values(cardLabels);

            const labelActivities = cardLabels.map((cardLabel) => ({
              publicId: generateUID(),
              type: "card.updated.label.added" as const,
              cardId: cardLabel.cardId,
              labelId: cardLabel.labelId,
              createdBy: args.createdBy,
              sourceBoardId: args.sourceBoardId,
            }));
            await tx.insert(cardActivities).values(labelActivities);
          }
        }

        if (card.checklists?.length) {
          const sortedChecklists = [...card.checklists].sort(
            (a, b) => a.index - b.index,
          );
          let checklistPosition: string | null = null;
          for (const checklist of sortedChecklists) {
            checklistPosition = generateKeyBetween(checklistPosition, null);
            const [createdChecklist] = await tx
              .insert(checklists)
              .values({
                publicId: generateUID(),
                name: checklist.name,
                createdBy: args.createdBy,
                cardId: createdCard.id,
                position: checklistPosition,
              })
              .returning({ id: checklists.id });

            if (!createdChecklist) continue;

            await tx.insert(cardActivities).values({
              publicId: generateUID(),
              type: "card.updated.checklist.added",
              cardId: createdCard.id,
              toTitle: checklist.name,
              createdBy: args.createdBy,
              sourceBoardId: args.sourceBoardId,
            });

            if (checklist.items.length) {
              let itemPosition: string | null = null;
              const itemValues = [...checklist.items]
                .sort((a, b) => a.index - b.index)
                .map((checklistItem) => ({
                  publicId: generateUID(),
                  title: checklistItem.title,
                  createdBy: args.createdBy,
                  checklistId: createdChecklist.id,
                  position: (itemPosition = generateKeyBetween(
                    itemPosition,
                    null,
                  )),
                  completed: !!checklistItem.completed,
                }));

              if (itemValues.length) {
                await tx.insert(checklistItems).values(itemValues);

                const itemActivities = itemValues.map((item) => ({
                  publicId: generateUID(),
                  type: "card.updated.checklist.item.added" as const,
                  cardId: createdCard.id,
                  toTitle: item.title,
                  createdBy: args.createdBy,
                  sourceBoardId: args.sourceBoardId,
                }));
                await tx.insert(cardActivities).values(itemActivities);
              }
            }
          }
        }
      }
    }

    return newBoard;
  });
};

export const moveToWorkspace = async (
  db: dbClient,
  boardId: number,
  targetWorkspaceId: number,
  movedBy: string,
  newSlug?: string,
) => {
  return db.transaction(async (tx) => {
    const [updatedBoard] = await tx
      .update(boards)
      .set({
        workspaceId: targetWorkspaceId,
        ...(newSlug && { slug: newSlug }),
        updatedAt: new Date(),
      })
      .where(eq(boards.id, boardId))
      .returning({
        publicId: boards.publicId,
        name: boards.name,
      });

    if (!updatedBoard) throw new Error("Failed to move board");

    await tx
      .delete(boardsToBoardLabels)
      .where(eq(boardsToBoardLabels.boardId, boardId));

    // Includes soft-deleted cards: their assignments point at members of the old
    // workspace and would come back on restore.
    const boardLists = await tx
      .select({ id: lists.id })
      .from(lists)
      .where(eq(lists.boardId, boardId));

    if (boardLists.length > 0) {
      const listIds = boardLists.map((l) => l.id);

      const boardCards = await tx
        .select({ id: cards.id })
        .from(cards)
        .where(inArray(cards.listId, listIds));

      if (boardCards.length > 0) {
        const cardIds = boardCards.map((c) => c.id);

        await tx
          .delete(cardToWorkspaceMembers)
          .where(inArray(cardToWorkspaceMembers.cardId, cardIds));
      }
    }

    // Board memberships reference members of the old workspace. Carry them
    // over (same role) for people who are also in the target workspace; the
    // mover is re-added as admin below. Everyone else loses access.
    await tx.execute(sql`
      INSERT INTO "board_members" ("boardId", "workspaceMemberId", "role", "createdBy", "createdAt")
      SELECT bm."boardId", target."id", bm."role", bm."createdBy", now()
      FROM "board_members" bm
      INNER JOIN "workspace_members" source ON source."id" = bm."workspaceMemberId"
      INNER JOIN "workspace_members" target ON target."userId" = source."userId"
        AND target."workspaceId" = ${targetWorkspaceId}
        AND target."deletedAt" IS NULL
        AND target."status" <> 'removed'
      WHERE bm."boardId" = ${boardId}
        AND source."userId" <> ${movedBy}
      ON CONFLICT DO NOTHING
    `);

    await tx
      .delete(boardMembers)
      .where(
        and(
          eq(boardMembers.boardId, boardId),
          notInArray(
            boardMembers.workspaceMemberId,
            tx
              .select({ id: workspaceMembers.id })
              .from(workspaceMembers)
              .where(eq(workspaceMembers.workspaceId, targetWorkspaceId)),
          ),
        ),
      );

    await boardMemberRepo.addCreatorAsAdmin(tx, {
      boardId,
      workspaceId: targetWorkspaceId,
      userId: movedBy,
    });

    return updatedBoard;
  });
};

export const addUserFavorite = async (
  db: dbClient,
  userId: string,
  boardId: number,
) => {
  return db
    .insert(userBoardFavorites)
    .values({
      userId,
      boardId,
    })
    .onConflictDoNothing()
    .returning();
};

export const removeUserFavorite = async (
  db: dbClient,
  userId: string,
  boardId: number,
) => {
  return db
    .delete(userBoardFavorites)
    .where(
      and(
        eq(userBoardFavorites.userId, userId),
        eq(userBoardFavorites.boardId, boardId),
      ),
    )
    .returning();
};
