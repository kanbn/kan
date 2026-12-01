import { describe, expect, it } from "vitest";

import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { boards, cards, lists } from "@kan/db/schema";

import { createTestDb, seedTestData } from "./test-db";

describe("workspace search", () => {
  it("ranks title words and prefixes, then title substrings, then descriptions", async () => {
    const db = await createTestDb();
    const { user, workspace } = await seedTestData(db);
    const [board] = await db
      .insert(boards)
      .values({
        publicId: "board1234567",
        name: "Login revamp",
        slug: "login-revamp",
        workspaceId: workspace.id,
        createdBy: user.id,
      })
      .returning();
    const [list] = await db
      .insert(lists)
      .values({
        publicId: "list12345678",
        name: "Todo",
        boardId: board!.id,
        createdBy: user.id,
      })
      .returning();
    const card = (publicId: string, title: string, description = "") => ({
      publicId,
      title,
      description,
      listId: list!.id,
      createdBy: user.id,
    });
    await db
      .insert(cards)
      .values([
        card("cardunrelate", "Pricing page", "<p>Nothing here</p>"),
        card(
          "carddescript",
          "Safari issue",
          "<p>Breaks the <b>login</b> form</p>",
        ),
        card("cardmidword1", "Relogin after timeout"),
        card("cardtitle123", "Fix login on Safari"),
        card("cardprefix12", "Logins are slow"),
        card("cardpercent1", "Up 100% this week"),
      ]);

    const search = (query: string, type?: "board" | "card", offset = 0) =>
      workspaceRepo
        .searchBoardsAndCards(db, workspace.id, query, {
          limit: 20,
          offset,
          type,
        })
        .then((rows) => rows.map((row) => row.publicId));

    expect(await search("login", "card")).toEqual([
      "cardtitle123",
      "cardprefix12",
      "cardmidword1",
      "carddescript",
    ]);
    expect(await search("logn", "card")).toContain("cardprefix12");
    expect(await search("logn", "card")).not.toContain("cardunrelate");
    expect(await search("login", "board")).toEqual(["board1234567"]);
    expect((await search("login")).length).toBe(5);
    expect(await search("login", "card", 3)).toEqual(["carddescript"]);
    expect(await search("100%", "card")).toEqual(["cardpercent1"]);
    expect(await search("   ")).toEqual([]);
    expect(await search("KAN-1", "board")).toEqual([]);
    expect(await search("KAN-99999999999")).toEqual([]);
  });
});
