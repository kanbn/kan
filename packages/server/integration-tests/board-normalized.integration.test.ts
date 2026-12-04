import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import * as boardRepo from "@kan/db/repository/board.repo";
import {
  boards,
  cards,
  cardsToLabels,
  cardToWorkspaceMembers,
  labels,
  lists,
  workspaceMembers,
} from "@kan/db/schema";

import { createTestDb, seedTestData } from "./test-db";

describe("board cards reference labels and members by ID", () => {
  it("lists each card member once on the board, leaving out deleted ones", async () => {
    const db = await createTestDb();
    const { user, workspace } = await seedTestData(db);
    const [board] = await db
      .insert(boards)
      .values({
        publicId: "board1234567",
        name: "Board",
        slug: "board",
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
    const [label] = await db
      .insert(labels)
      .values({
        publicId: "label1234567",
        name: "Bug",
        colourCode: "#ff0000",
        boardId: board!.id,
        createdBy: user.id,
      })
      .returning();
    const [admin] = await db
      .select()
      .from(workspaceMembers)
      .where(eq(workspaceMembers.publicId, "wm1234567890"));
    const [gone] = await db
      .insert(workspaceMembers)
      .values({
        publicId: "wmgone123456",
        email: "gone@example.com",
        workspaceId: workspace.id,
        createdBy: user.id,
        role: "member",
        status: "active",
        deletedAt: new Date(),
      })
      .returning();
    const created = await db
      .insert(cards)
      .values(
        ["card00000001", "card00000002"].map((publicId) => ({
          publicId,
          title: publicId,
          listId: list!.id,
          createdBy: user.id,
        })),
      )
      .returning();
    await db
      .insert(cardsToLabels)
      .values({ cardId: created[0]!.id, labelId: label!.id });
    await db.insert(cardToWorkspaceMembers).values([
      ...created.map((card) => ({
        cardId: card.id,
        workspaceMemberId: admin!.id,
      })),
      { cardId: created[0]!.id, workspaceMemberId: gone!.id },
    ]);

    const result = await boardRepo.getByPublicId(db, "board1234567", user.id, {
      members: [],
      labels: [],
      lists: [],
      dueDate: [],
      priorities: [],
      type: "regular",
      cardView: "summary",
    });

    expect(
      result?.lists[0]?.cards.map(({ labelPublicIds, memberPublicIds }) => ({
        labelPublicIds,
        memberPublicIds,
      })),
    ).toEqual([
      { labelPublicIds: ["label1234567"], memberPublicIds: ["wm1234567890"] },
      { labelPublicIds: [], memberPublicIds: ["wm1234567890"] },
    ]);
    expect(result?.members.map((member) => member.publicId)).toEqual([
      "wm1234567890",
    ]);
  });
});
