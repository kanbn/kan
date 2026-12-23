import { PGlite } from "@electric-sql/pglite";
import { and, asc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { pgliteExtensions } from "@kan/db/client";
import * as cardActivityRepo from "@kan/db/repository/cardActivity.repo";
import * as cardAttachmentRepo from "@kan/db/repository/cardAttachment.repo";
import * as checklistRepo from "@kan/db/repository/checklist.repo";
import * as integrationsRepo from "@kan/db/repository/integration.repo";
import {
  boards,
  cardActivities,
  cards,
  checklistItems,
  checklists,
  comments,
  lists,
  users,
  workspaces,
} from "@kan/db/schema";
import * as schema from "@kan/db/schema";
import * as permissions from "@kan/server/utils/permissions";
import * as trelloToken from "@kan/server/utils/trello-token";

import { ImportService } from "../import.service.js";
import * as trelloCover from "../trello-card-cover.js";

type TestDb = ReturnType<typeof drizzle<typeof schema>>;
const testDb = vi.hoisted(() => ({ current: undefined as TestDb | undefined }));
vi.mock("../../../common/session.util.js", () => ({
  get db() {
    return testDb.current;
  },
}));

let client: PGlite | undefined;
let db: TestDb;

const suffix = crypto.randomUUID().slice(0, 8);
let userId: string;
let workspaceId: number;
const workspacePublicId = `wsimp${suffix}`.slice(0, 12).padEnd(12, "0");

const must = <T>(value: T | undefined | null): T => {
  if (value == null) throw new Error("Expected a row");
  return value;
};

const checkItem = (id: string, name: string, pos: number, done = false) => ({
  id,
  name,
  pos,
  state: done ? "complete" : "incomplete",
});

const card = (id: string, idList: string, pos: number, extra = {}) => ({
  id,
  name: id,
  desc: "",
  idList,
  pos,
  labels: [],
  idChecklists: [],
  checkItemStates: [],
  ...extra,
});

const commentAction = (
  index: number,
  text = `Comment ${index}`,
  cardId = "c1",
) => ({
  id: `action${index}`,
  type: "commentCard",
  date: new Date(Date.UTC(2025, 0, 1, 0, 0, index, 123)).toISOString(),
  data: { card: { id: cardId }, text },
});

const fullCommentPage = () =>
  Array.from({ length: 1000 }, (_, i) => commentAction(1000 - i));

const commentBoard = (name: string, actions: unknown[]) => ({
  id: "tb",
  name,
  labels: [],
  lists: [{ id: "open", name: "Open" }],
  cards: [
    card("c1", "open", 1),
    card("c2", "open", 2),
    card("c3", "closed", 1),
  ],
  checklists: [],
  actions,
});

const stubTrello = (responses: Record<string, unknown>) =>
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      const path = /\/boards\/([^?]+)/.exec(url)?.[1] ?? "";
      const body = responses[path];
      return Promise.resolve({
        ok: !!body,
        status: body ? 200 : 404,
        json: () => Promise.resolve(body),
      } as Response);
    }),
  );

const importBoards = (boardIds: string[]) =>
  new ImportService().importTrelloBoards({
    boardIds,
    workspacePublicId,
    userId,
  });

const boardNamed = (name: string) =>
  db.query.boards.findFirst({
    where: and(eq(boards.workspaceId, workspaceId), eq(boards.name, name)),
  });

const cardsWithComments = async (name: string) => {
  const board = must(await boardNamed(name));
  const list = await db.query.lists.findFirst({
    where: eq(lists.boardId, board.id),
    with: {
      cards: {
        orderBy: asc(cards.position),
        with: {
          comments: { orderBy: asc(comments.id) },
          activities: { orderBy: asc(cardActivities.id) },
        },
      },
    },
  });
  return must(list).cards;
};

beforeAll(async () => {
  client = new PGlite({ extensions: pgliteExtensions });
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "../../packages/db/migrations" });
  testDb.current = db;

  const [user] = await db
    .insert(users)
    .values({
      id: crypto.randomUUID(),
      name: "Importer",
      email: `importer-${suffix}@example.com`,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning();
  userId = must(user).id;
  const [workspace] = await db
    .insert(workspaces)
    .values({
      publicId: workspacePublicId,
      name: "Import workspace",
      slug: `import-${suffix}`,
      createdBy: userId,
      createdAt: new Date(),
    })
    .returning();
  workspaceId = must(workspace).id;
}, 60_000);

afterAll(async () => {
  await client?.close();
});

beforeEach(() => {
  process.env.TRELLO_APP_API_KEY = "trello-key";
  vi.spyOn(permissions, "assertPermission").mockResolvedValue(undefined);
  vi.spyOn(integrationsRepo, "getProviderForUser").mockResolvedValue({
    accessToken: "encrypted",
  } as never);
  vi.spyOn(trelloToken, "decryptTrelloToken").mockReturnValue("token");
  vi.spyOn(trelloToken, "isEncryptedTrelloToken").mockReturnValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Trello import (database)", () => {
  it("imports lists, cards, checklists, labels and due dates in Trello's order", async () => {
    const name = `Roadmap ${suffix}`;
    stubTrello({
      tb1: {
        id: "tb1",
        name,
        labels: [
          { id: "l1", name: "Bug", color: "red" },
          { id: "l2", name: "", color: "green_dark" },
          { id: "l3", name: "", color: null },
        ],
        lists: [
          { id: "done", name: "Done", pos: 2 },
          { id: "todo", name: "To do", pos: 1 },
        ],
        cards: [
          card("c1", "todo", 2, {
            due: "2026-12-01T09:00:00.000Z",
            labels: [{ id: "l1" }, { id: "l2" }],
          }),
          card("c2", "todo", 1),
          card("c3", "done", 1),
        ],
        // c2's checklist sorts between c1's two, which used to mismatch ids.
        checklists: [
          {
            id: "k1",
            idCard: "c1",
            name: "c1 second",
            pos: 3,
            checkItems: [
              checkItem("i1", "b", 2),
              checkItem("i2", "a", 1, true),
            ],
          },
          {
            id: "k2",
            idCard: "c2",
            name: "c2 only",
            pos: 2,
            checkItems: [checkItem("i3", "c2 item", 1)],
          },
          {
            id: "k3",
            idCard: "c1",
            name: "c1 first",
            pos: 1,
            checkItems: [checkItem("i4", "first item", 1)],
          },
        ],
      },
    });

    await expect(importBoards(["tb1"])).resolves.toEqual({
      boardsCreated: 1,
      failures: [],
    });

    const board = await boardNamed(name);
    const boardLists = await db.query.lists.findMany({
      where: eq(lists.boardId, must(board).id),
      orderBy: asc(lists.position),
      with: {
        cards: {
          orderBy: asc(cards.position),
          with: {
            labels: { with: { label: true } },
            checklists: {
              orderBy: asc(checklists.position),
              with: { items: { orderBy: asc(checklistItems.position) } },
            },
          },
        },
      },
    });

    expect(
      boardLists.map((list) => ({
        list: list.name,
        cards: list.cards.map((c) => ({
          title: c.title,
          due: c.dueDate?.toISOString() ?? null,
          labels: c.labels.map((l) => l.label.name).sort(),
          checklists: c.checklists.map((checklist) => ({
            name: checklist.name,
            items: checklist.items.map((i) => [i.title, i.completed]),
          })),
        })),
      })),
    ).toEqual([
      {
        list: "To do",
        cards: [
          {
            title: "c2",
            due: null,
            labels: [],
            checklists: [{ name: "c2 only", items: [["c2 item", false]] }],
          },
          {
            title: "c1",
            due: "2026-12-01T09:00:00.000Z",
            labels: ["Bug", "Green dark"],
            checklists: [
              { name: "c1 first", items: [["first item", false]] },
              {
                name: "c1 second",
                items: [
                  ["a", true],
                  ["b", false],
                ],
              },
            ],
          },
        ],
      },
      {
        list: "Done",
        cards: [{ title: "c3", due: null, labels: [], checklists: [] }],
      },
    ]);
  });

  it("imports overlapping comment pages once, oldest first, with matching activities", async () => {
    const name = `Discussion ${suffix}`;
    stubTrello({
      tb: commentBoard(name, fullCommentPage()),
      "tb/actions": [commentAction(1), commentAction(0)],
    });

    await expect(importBoards(["tb"])).resolves.toEqual({
      boardsCreated: 1,
      failures: [],
    });

    const [first] = await cardsWithComments(name);
    const { comments: imported, activities } = must(first);
    expect(imported).toHaveLength(1001);
    expect(imported.map((c) => c.createdAt.toISOString())).toEqual(
      Array.from({ length: 1001 }, (_, i) => commentAction(i).date),
    );
    expect(activities).toMatchObject([
      { type: "card.created", createdBy: userId },
      ...imported.map((c) => ({
        type: "card.updated.comment.added",
        cardId: c.cardId,
        commentId: c.id,
        toComment: c.comment,
        createdAt: c.createdAt,
        createdBy: null,
      })),
    ]);
    const pages = vi
      .mocked(fetch)
      .mock.calls.map(
        ([url]) => new URL(url instanceof Request ? url.url : url).searchParams,
      );
    expect(pages.length).toBe(2);
    expect(pages[0]?.get("actions")).toBe("commentCard");
    expect(pages[0]?.get("actions_limit")).toBe("1000");
    expect(pages[1]?.get("filter")).toBe("commentCard");
    expect(pages[1]?.get("limit")).toBe("1000");
    expect(pages[1]?.get("before")).toBe("action1");
  });

  it("inserts comments tied to the same millisecond oldest first", async () => {
    const name = `Tied comments ${suffix}`;
    const older = commentAction(1, "Older");
    stubTrello({
      tb: commentBoard(name, [
        { ...commentAction(2, "Newer"), date: older.date },
        older,
      ]),
    });

    await importBoards(["tb"]);
    const [first] = await cardsWithComments(name);
    expect(must(first).comments).toMatchObject([
      { comment: expect.stringContaining("Older") },
      { comment: expect.stringContaining("Newer") },
    ]);
  });

  it("uses the import time for comments with invalid or missing dates", async () => {
    const name = `Undated comments ${suffix}`;
    const dated = commentAction(1);
    stubTrello({
      tb: commentBoard(name, [
        { ...commentAction(3), date: "invalid" },
        dated,
        { ...commentAction(2), date: undefined },
      ]),
    });

    await expect(importBoards(["tb"])).resolves.toEqual({
      boardsCreated: 1,
      failures: [],
    });
    const [first] = await cardsWithComments(name);
    const { comments: imported, activities, createdAt } = must(first);
    const times = [new Date(dated.date), createdAt, createdAt];
    expect(imported.map((c) => c.createdAt)).toEqual(times);
    expect(activities.slice(1).map((a) => a.createdAt)).toEqual(times);
  });

  it("credits Trello authors without assigning Kan users and skips empty or unmapped comments", async () => {
    const name = `Authors ${suffix}`;
    stubTrello({
      tb: commentBoard(name, [
        { ...commentAction(8), type: "updateCard" },
        { ...commentAction(7), data: { text: "Missing card" } },
        {
          ...commentAction(6, "First <draft>\n& review"),
          memberCreator: { fullName: "Ada & Co", username: "ada" },
        },
        {
          ...commentAction(5, "Second", "c2"),
          memberCreator: { username: "sam" },
        },
        commentAction(4, "No author"),
        commentAction(3, "Excluded list", "c3"),
        commentAction(2, "Archived card", "missing"),
        commentAction(1, " \n "),
        commentAction(0, ""),
      ]),
    });

    await expect(importBoards(["tb"])).resolves.toEqual({
      boardsCreated: 1,
      failures: [],
    });
    const [first, second] = await cardsWithComments(name);
    expect(must(first).comments).toMatchObject([
      {
        comment: "<p><strong>Trello</strong><br>No author</p>",
        createdBy: null,
      },
      {
        comment:
          "<p><strong>Ada &amp; Co (Trello)</strong><br>First &lt;draft&gt;<br>&amp; review</p>",
        createdBy: null,
      },
    ]);
    expect(must(second).comments).toMatchObject([
      {
        comment: "<p><strong>sam (Trello)</strong><br>Second</p>",
        createdBy: null,
      },
    ]);
  });

  it("reports a failed comment page without importing a partial board", async () => {
    const name = `Incomplete ${suffix}`;
    stubTrello({ tb: commentBoard(name, fullCommentPage()) });
    await expect(importBoards(["tb"])).resolves.toEqual({
      boardsCreated: 0,
      failures: [{ boardId: "tb", boardName: name, code: "not_found" }],
    });
    expect(await boardNamed(name)).toBeUndefined();
  });

  it("rolls back the board and its comments if comment activities fail", async () => {
    const name = `Rollback ${suffix}`;
    stubTrello({ tb: commentBoard(name, [commentAction(0, name)]) });
    const bulkCreate = cardActivityRepo.bulkCreate;
    vi.spyOn(cardActivityRepo, "bulkCreate").mockImplementation((tx, batch) => {
      if (batch.some((a) => a.type === "card.updated.comment.added"))
        throw new Error("activity insert failed");
      return bulkCreate(tx, batch);
    });
    await expect(importBoards(["tb"])).resolves.toEqual({
      boardsCreated: 0,
      failures: [{ boardId: "tb", boardName: name, code: "unknown" }],
    });
    expect(await boardNamed(name)).toBeUndefined();
    expect(
      await db.query.comments.findFirst({
        where: eq(
          comments.comment,
          `<p><strong>Trello</strong><br>${name}</p>`,
        ),
      }),
    ).toBeUndefined();
  });

  it.each([
    { attachmentWrite: "passes", fails: false },
    { attachmentWrite: "rolls back", fails: true },
  ])(
    "imports comments and covers when the cover attachment write $attachmentWrite",
    async ({ fails }) => {
      const name = `Covers ${fails ? "rollback" : "saved"} ${suffix}`;
      vi.stubEnv("NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME", "test-bucket");
      const importImage = vi
        .spyOn(trelloCover, "importTrelloCardCover")
        .mockResolvedValue({ size: 123, contentType: "image/png" });
      const cleanupCover = vi
        .spyOn(trelloCover, "cleanupTrelloCardCover")
        .mockResolvedValue(undefined);
      if (fails) {
        const createImportedCover = cardAttachmentRepo.createImportedCover;
        vi.spyOn(
          cardAttachmentRepo,
          "createImportedCover",
        ).mockImplementationOnce((tx, input) =>
          createImportedCover(tx, { ...input, createdBy: crypto.randomUUID() }),
        );
      }
      stubTrello({
        covers: {
          id: "covers",
          name,
          labels: [],
          lists: [{ id: "todo", name: "To do" }],
          checklists: [],
          actions: [commentAction(0, "Review the cover", "image")],
          cards: [
            card("image", "todo", 1, {
              idAttachmentCover: "a1",
              attachments: [
                {
                  id: "a1",
                  name: "selected cover.png",
                  url: "https://trello.com/1/cards/image/attachments/a1/download/selected%20cover.png",
                  isUpload: true,
                },
              ],
              cover: { color: "red", size: "full" },
            }),
            card("colour", "todo", 2, {
              cover: { color: "red", size: "full" },
            }),
          ],
        },
      });

      await expect(importBoards(["covers"])).resolves.toEqual({
        boardsCreated: 1,
        failures: [],
      });

      const board = must(await boardNamed(name));
      const list = must(
        await db.query.lists.findFirst({
          where: eq(lists.boardId, board.id),
          with: {
            cards: {
              orderBy: asc(cards.position),
              with: { coverAttachment: true, comments: true },
            },
          },
        }),
      );
      const [image, colour] = list.cards;
      const prepared = must(importImage.mock.calls[0]?.[0]);
      expect(prepared.targetKey).toMatch(new RegExp(`^${workspacePublicId}/`));
      expect(must(image).comments).toMatchObject([
        {
          comment: "<p><strong>Trello</strong><br>Review the cover</p>",
          createdBy: null,
        },
      ]);
      if (fails) {
        expect(image).toMatchObject({
          title: "image",
          coverColourCode: "#f87168",
          coverSize: "full",
          coverAttachment: null,
        });
        expect(cleanupCover).toHaveBeenCalledExactlyOnceWith({
          bucket: "test-bucket",
          attachmentPublicId: prepared.attachmentPublicId,
          s3Key: prepared.targetKey,
        });
      } else {
        expect(image).toMatchObject({
          title: "image",
          coverColourCode: null,
          coverSize: "full",
          coverAttachment: {
            filename: "selected_cover.png",
            originalFilename: "selected cover.png",
            contentType: "image/png",
            size: 123,
            s3Key: prepared.targetKey,
          },
        });
        expect(cleanupCover).not.toHaveBeenCalled();
      }
      expect(colour).toMatchObject({
        title: "colour",
        coverColourCode: "#f87168",
        coverSize: "full",
        coverAttachment: null,
      });
    },
  );

  it("imports a board too large for a single insert", async () => {
    const name = `Archive ${suffix}`;
    const bigCards = Array.from({ length: 1200 }, (_, i) =>
      card(`big${i}`, "archive", i),
    );
    stubTrello({
      tb2: {
        id: "tb2",
        name,
        labels: [],
        lists: [{ id: "archive", name: "Archive", pos: 1 }],
        cards: bigCards,
        checklists: [
          {
            id: "kbig",
            idCard: "big0",
            name: "Big",
            pos: 1,
            checkItems: Array.from({ length: 2500 }, (_, i) =>
              checkItem(`ib${i}`, `item ${i}`, i),
            ),
          },
        ],
      },
    });

    await expect(importBoards(["tb2"])).resolves.toMatchObject({
      boardsCreated: 1,
    });

    const board = await boardNamed(name);
    const [list] = await db.query.lists.findMany({
      where: eq(lists.boardId, must(board).id),
    });
    const importedCards = await db.query.cards.findMany({
      where: eq(cards.listId, must(list).id),
      columns: { id: true },
    });
    expect(importedCards).toHaveLength(1200);
    const [bigChecklist] = await db.query.checklists.findMany({
      where: inArray(
        checklists.cardId,
        importedCards.map((c) => c.id),
      ),
    });
    const items = await db.query.checklistItems.findMany({
      where: eq(checklistItems.checklistId, must(bigChecklist).id),
    });
    expect(items).toHaveLength(2500);
  });

  it("trims text longer than its column instead of failing the board", async () => {
    const long = (prefix: string, length: number) =>
      prefix + "x".repeat(length - prefix.length);
    const name = long(`Long ${suffix} `, 300);
    // The emoji straddles the 500 limit, so a UTF-16 slice would split it.
    const item = `${"y".repeat(499)}😀${"z".repeat(100)}`;
    stubTrello({
      tb3: {
        id: "tb3",
        name,
        labels: [{ id: "l1", name: long("label", 300), color: "red" }],
        lists: [{ id: "list", name: long("list", 300), pos: 1 }],
        cards: [
          card("c1", "list", 1, {
            name: long("card", 2500),
            labels: [{ id: "l1" }],
          }),
        ],
        checklists: [
          {
            id: "k1",
            idCard: "c1",
            name: long("checklist", 300),
            pos: 1,
            checkItems: [checkItem("i1", item, 1)],
          },
        ],
      },
    });

    await expect(importBoards(["tb3"])).resolves.toEqual({
      boardsCreated: 1,
      failures: [],
    });

    const board = must(await boardNamed(name.slice(0, 255)));
    const [list] = await db.query.lists.findMany({
      where: eq(lists.boardId, board.id),
      with: {
        cards: {
          with: {
            labels: { with: { label: true } },
            checklists: { with: { items: true } },
          },
        },
      },
    });
    const importedCard = must(must(list).cards[0]);
    const checklist = must(importedCard.checklists[0]);

    expect({
      list: must(list).name.length,
      card: importedCard.title.length,
      label: must(importedCard.labels[0]).label.name.length,
      checklist: checklist.name.length,
    }).toEqual({ list: 255, card: 2000, label: 255, checklist: 255 });
    expect(must(checklist.items[0]).title).toBe(`${"y".repeat(499)}😀`);
  });

  it("leaves nothing behind when a board fails partway, and imports the others", async () => {
    const failing = `Half ${suffix}`;
    const fine = `Fine ${suffix}`;
    const trelloBoard = (id: string, boardName: string) => ({
      id,
      name: boardName,
      labels: [{ id: `${id}l`, name: "Bug", color: "red" }],
      lists: [{ id: `${id}list`, name: "List", pos: 1 }],
      cards: [card(`${id}c`, `${id}list`, 1)],
      checklists: [
        {
          id: `${id}k`,
          idCard: `${id}c`,
          name: "Steps",
          pos: 1,
          checkItems: [checkItem(`${id}i`, "step", 1)],
        },
      ],
    });
    stubTrello({
      half: trelloBoard("half", failing),
      fine: trelloBoard("fine", fine),
    });
    const realBulkCreateItems = checklistRepo.bulkCreateItems;
    vi.spyOn(checklistRepo, "bulkCreateItems").mockImplementation(
      async (tx, items) => {
        const [checklist] = await tx
          .select({ name: boards.name })
          .from(checklists)
          .innerJoin(cards, eq(cards.id, checklists.cardId))
          .innerJoin(lists, eq(lists.id, cards.listId))
          .innerJoin(boards, eq(boards.id, lists.boardId))
          .where(eq(checklists.id, must(items[0]).checklistId));
        if (checklist?.name === failing) throw new Error("insert failed");
        return realBulkCreateItems(tx, items);
      },
    );

    await expect(importBoards(["half", "fine", "missing"])).resolves.toEqual({
      boardsCreated: 1,
      failures: [
        { boardId: "half", boardName: failing, code: "unknown" },
        { boardId: "missing", boardName: null, code: "not_found" },
      ],
    });

    expect(await boardNamed(failing)).toBeUndefined();
    expect(await boardNamed(fine)).toBeDefined();
  });
});
