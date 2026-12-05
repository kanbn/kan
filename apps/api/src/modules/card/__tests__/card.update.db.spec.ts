import { asc, eq, sql } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import * as cardRepo from "@kan/db/repository/card.repo";
import * as cardActivityRepo from "@kan/db/repository/cardActivity.repo";
import {
  boards,
  cardActivities,
  cards,
  lists,
  users,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import * as notifications from "@kan/server/utils/notifications";
import * as permissions from "@kan/server/utils/permissions";
import * as webhook from "@kan/server/utils/webhook";

import { db } from "../../../common/session.util.js";
import { CardService } from "../card.service.js";

// Runs against the real database: what matters here is what is left in it
// when a write fails halfway.

const service = new CardService();
const uid = () => crypto.randomUUID().replaceAll("-", "").slice(0, 12);
const must = <T>(value: T | undefined | null): T => {
  if (value == null) throw new Error("Expected a value");
  return value;
};

let userId: string;
let workspaceId: number;
let boardId: number;
let todoPublicId: string;
let donePublicId: string;
let todoId: number;
let doneId: number;
let cardPublicId: string;
let cardId: number;

beforeAll(async () => {
  const suffix = uid();
  const [user] = await db
    .insert(users)
    .values({
      id: crypto.randomUUID(),
      name: "Editor",
      email: `priority-${suffix}@example.com`,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning();
  userId = must(user).id;
  const [workspace] = await db
    .insert(workspaces)
    .values({
      publicId: uid(),
      name: "Workspace",
      slug: `priority-${suffix}`,
      createdBy: userId,
      createdAt: new Date(),
    })
    .returning();
  workspaceId = must(workspace).id;
  await db.insert(workspaceMembers).values({
    publicId: uid(),
    email: must(user).email,
    userId,
    workspaceId,
    role: "admin",
    status: "active",
    createdBy: userId,
    createdAt: new Date(),
  });
  const [board] = await db
    .insert(boards)
    .values({
      publicId: uid(),
      name: "Board",
      slug: `board-${suffix}`,
      createdBy: userId,
      workspaceId,
    })
    .returning();
  boardId = must(board).id;
  todoPublicId = uid();
  donePublicId = uid();
  const insertedLists = await db
    .insert(lists)
    .values([
      {
        publicId: todoPublicId,
        name: "To do",
        index: 0,
        createdBy: userId,
        boardId,
      },
      {
        publicId: donePublicId,
        name: "Done",
        index: 1,
        createdBy: userId,
        boardId,
      },
    ])
    .returning();
  todoId = must(insertedLists[0]).id;
  doneId = must(insertedLists[1]).id;
});

beforeEach(async () => {
  vi.restoreAllMocks();
  for (const fn of [
    "assertPermission",
    "assertBoardAccess",
    "assertCanEdit",
    "assertCanDelete",
  ] as const)
    vi.spyOn(permissions, fn).mockResolvedValue(undefined);
  vi.spyOn(webhook, "sendWebhooksForWorkspace").mockResolvedValue(undefined);
  vi.spyOn(notifications, "sendMentionEmails").mockResolvedValue(undefined);

  cardPublicId = uid();
  const [card] = await db
    .insert(cards)
    .values({
      publicId: cardPublicId,
      title: "Old",
      index: 0,
      position: "a0",
      createdBy: userId,
      listId: todoId,
      priority: "medium",
    })
    .returning();
  cardId = must(card).id;
});

afterAll(async () => {
  vi.restoreAllMocks();
  await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
});

const update = (input: {
  title?: string;
  priority?: "urgent" | "high" | "medium" | "low" | null;
  listPublicId?: string;
}) => service.update({ cardPublicId, userId, userName: "Editor", ...input });

const stored = async () =>
  must(
    await db.query.cards.findFirst({
      columns: { title: true, priority: true, listId: true },
      where: eq(cards.id, cardId),
    }),
  );

const history = () =>
  db.query.cardActivities.findMany({
    columns: { type: true, fromPriority: true, toPriority: true },
    where: eq(cardActivities.cardId, cardId),
    orderBy: asc(cardActivities.id),
  });

describe("CardService.update against the database", () => {
  it("saves the priority with its history and returns it", async () => {
    const result = await update({ priority: "high" });

    expect(result.priority).toBe("high");
    expect((await stored()).priority).toBe("high");
    expect(await history()).toEqual([
      {
        type: "card.updated.priority",
        fromPriority: "medium",
        toPriority: "high",
      },
    ]);
    expect(webhook.sendWebhooksForWorkspace).toHaveBeenCalledTimes(1);
  });

  it("clears the priority with null", async () => {
    const result = await update({ priority: null });

    expect(result.priority).toBeNull();
    expect((await stored()).priority).toBeNull();
    expect(await history()).toEqual([
      {
        type: "card.updated.priority",
        fromPriority: "medium",
        toPriority: null,
      },
    ]);
  });

  it("changes nothing, and logs nothing, for the same priority", async () => {
    await update({ priority: "medium" });

    expect((await stored()).priority).toBe("medium");
    expect(await history()).toEqual([]);
  });

  it("returns the new priority when the same request moves the card", async () => {
    const result = await update({
      priority: "urgent",
      listPublicId: donePublicId,
    });

    expect(result.priority).toBe("urgent");
    expect(await stored()).toMatchObject({
      priority: "urgent",
      listId: doneId,
    });
    expect((await history()).map((entry) => entry.type).sort()).toEqual([
      "card.updated.list",
      "card.updated.priority",
    ]);
  });

  it("leaves the card as it was when its history can't be saved", async () => {
    vi.spyOn(cardActivityRepo, "bulkCreate").mockRejectedValue(
      new Error("history insert failed"),
    );

    await expect(update({ title: "New", priority: "high" })).rejects.toThrow(
      "history insert failed",
    );

    expect(await stored()).toEqual({
      title: "Old",
      priority: "medium",
      listId: todoId,
    });
    expect(await history()).toEqual([]);
    expect(webhook.sendWebhooksForWorkspace).not.toHaveBeenCalled();
  });

  it("leaves the card in its list when it was moved and the history can't be saved", async () => {
    vi.spyOn(cardActivityRepo, "bulkCreate").mockRejectedValue(
      new Error("history insert failed"),
    );

    await expect(
      update({ priority: "low", listPublicId: donePublicId }),
    ).rejects.toThrow("history insert failed");

    expect(await stored()).toEqual({
      title: "Old",
      priority: "medium",
      listId: todoId,
    });
    expect(webhook.sendWebhooksForWorkspace).not.toHaveBeenCalled();
  });
});

// Two requests on the same card must each see what the other left behind, and
// must not wait on each other in opposite orders.
describe("CardService.update with overlapping requests", () => {
  // Both requests read the card before either one writes, as two requests
  // arriving together do.
  const bothReadFirst = () => {
    const read = cardRepo.getByPublicId;
    let arrived = 0;
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (open = resolve));
    vi.spyOn(cardRepo, "getByPublicId").mockImplementation((async (
      ...args: Parameters<typeof read>
    ) => {
      const row = await read(...args);
      if (++arrived <= 2) {
        if (arrived === 2) open();
        await gate;
      }
      return row;
    }) as never);
  };

  const priorityHistory = async () =>
    (await history()).filter((entry) => entry.type === "card.updated.priority");

  it("records one change when two requests set the same priority", async () => {
    bothReadFirst();

    await Promise.all([
      update({ priority: "high" }),
      update({ priority: "high" }),
    ]);

    expect((await stored()).priority).toBe("high");
    expect(await priorityHistory()).toEqual([
      {
        type: "card.updated.priority",
        fromPriority: "medium",
        toPriority: "high",
      },
    ]);
  });

  it("starts the second change from the value the first one left", async () => {
    bothReadFirst();

    await Promise.all([
      update({ priority: "high" }),
      update({ priority: "urgent" }),
    ]);

    const events = await priorityHistory();
    expect(events).toHaveLength(2);
    expect(events[0]?.fromPriority).toBe("medium");
    expect(events[1]?.fromPriority).toBe(events[0]?.toPriority);
    expect((await stored()).priority).toBe(events[1]?.toPriority);
  });

  // Needs a server that runs the two transactions at once: PGlite runs one
  // at a time, so there is nothing to wait on. Run it with POSTGRES_URL set.
  it.skipIf(!process.env.POSTGRES_URL)(
    "completes both when one request edits and moves the card and another only moves it",
    async () => {
      const write = cardRepo.update;
      let written: () => void = () => undefined;
      const hasWritten = new Promise<void>((resolve) => (written = resolve));
      let resume: () => void = () => undefined;
      const resumed = new Promise<void>((resolve) => (resume = resolve));
      vi.spyOn(cardRepo, "update").mockImplementation(
        async (...args: Parameters<typeof write>) => {
          const row = await write(...args);
          written();
          await resumed;
          return row;
        },
      );

      const waiting = async () => {
        const result = await db.execute(
          sql`select count(*)::int as n from pg_stat_activity
              where datname = current_database() and wait_event_type = 'Lock'`,
        );
        return Number((result.rows[0] as { n: number }).n);
      };

      const editing = update({
        title: "Renamed",
        priority: "high",
        listPublicId: donePublicId,
      });
      await hasWritten;
      const moving = update({ listPublicId: donePublicId });
      // The mover is waiting for the card, or for a list the editor holds;
      // only now does the editor go on to move the card.
      for (let i = 0; i < 100 && (await waiting()) === 0; i++)
        await new Promise((resolve) => setTimeout(resolve, 50));
      resume();

      const outcomes = await Promise.allSettled([editing, moving]);

      // A deadlock the server breaks shows up as a rejection with code 40P01.
      expect(
        outcomes.flatMap((outcome) =>
          outcome.status === "rejected"
            ? [
                (outcome.reason as { cause?: { code?: string } }).cause?.code ??
                  String(outcome.reason),
              ]
            : [],
        ),
      ).toEqual([]);
      expect(await stored()).toEqual({
        title: "Renamed",
        priority: "high",
        listId: doneId,
      });
      expect(
        (await history()).filter((entry) => entry.type === "card.updated.list"),
      ).toHaveLength(1);
    },
  );
});
