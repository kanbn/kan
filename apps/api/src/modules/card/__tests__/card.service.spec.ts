import { ForbiddenException } from "@nestjs/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as cardRepo from "@kan/db/repository/card.repo";
import { CardLabelBoardError } from "@kan/db/repository/card.repo";
import * as cardActivityRepo from "@kan/db/repository/cardActivity.repo";
import * as cardAttachmentRepo from "@kan/db/repository/cardAttachment.repo";
import * as cardCommentRepo from "@kan/db/repository/cardComment.repo";
import * as labelRepo from "@kan/db/repository/label.repo";
import * as listRepo from "@kan/db/repository/list.repo";
import { InvalidCursorError } from "@kan/db/repository/pagination";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import * as avatarUrls from "@kan/server/utils/avatarUrls";
import * as notifications from "@kan/server/utils/notifications";
import * as permissions from "@kan/server/utils/permissions";
import * as webhook from "@kan/server/utils/webhook";
import * as sharedUtils from "@kan/shared/utils";

import { CardService } from "../card.service.js";

const cardMeta = (visibility: "public" | "private" = "private") => ({
  id: 5,
  createdBy: "user_1",
  workspaceId: 1,
  workspaceVisibility: visibility,
  listName: "To do",
  boardId: 2,
  boardType: "regular",
  boardPublicId: "board_123456",
  boardName: "Board",
});

const list = {
  id: 7,
  publicId: "list_1234567",
  name: "To do",
  workspaceId: 1,
  boardId: 2,
  boardType: "regular",
  boardPublicId: "board_123456",
  boardName: "Board",
};

const cardDetail = {
  publicId: "card_1234567",
  dueDate: new Date("2026-03-01T00:00:00.000Z"),
  attachments: [],
  members: [{ publicId: "member_1234", email: "ann@example.com" }],
};

let service: CardService;

beforeEach(() => {
  vi.restoreAllMocks();
  for (const fn of [
    "assertPermission",
    "assertBoardAccess",
    "assertCanEdit",
    "assertCanDelete",
  ] as const)
    vi.spyOn(permissions, fn).mockResolvedValue(undefined);
  vi.spyOn(permissions, "canSeeMemberEmails").mockResolvedValue(true);
  vi.spyOn(permissions, "filterBoardAssignable").mockImplementation(((
    _db: unknown,
    _board: unknown,
    members: unknown[],
  ) => Promise.resolve(members)) as never);
  vi.spyOn(avatarUrls, "createAvatarUrlResolver").mockReturnValue(
    vi.fn() as never,
  );
  vi.spyOn(webhook, "sendWebhooksForWorkspace").mockResolvedValue(undefined);
  vi.spyOn(notifications, "sendMentionEmails").mockResolvedValue(undefined);
  vi.spyOn(cardActivityRepo, "create").mockResolvedValue(undefined);
  vi.spyOn(cardActivityRepo, "bulkCreate").mockResolvedValue(
    undefined as never,
  );
  vi.spyOn(cardRepo, "getWorkspaceAndCardIdByCardPublicId").mockResolvedValue(
    cardMeta() as never,
  );
  service = new CardService();
});

// For methods that end by returning the card or comment as GET does.
const stubDetail = () => {
  vi.spyOn(service, "byId").mockImplementation(
    async ({ cardPublicId }) => ({ publicId: cardPublicId }) as never,
  );
  vi.spyOn(service, "getComment").mockImplementation(
    async ({ commentPublicId }) => ({ publicId: commentPublicId }) as never,
  );
};

describe("CardService.byId", () => {
  beforeEach(() => {
    vi.spyOn(cardRepo, "getWithListAndMembersByPublicId").mockResolvedValue(
      cardDetail as never,
    );
  });

  it("lets anonymous callers read cards on public boards", async () => {
    vi.spyOn(cardRepo, "getWorkspaceAndCardIdByCardPublicId").mockResolvedValue(
      cardMeta("public") as never,
    );

    const result = await service.byId({ cardPublicId: "card_1234567" });

    expect(permissions.assertPermission).not.toHaveBeenCalled();
    expect(result.dueDate).toBe("2026-03-01T00:00:00.000Z");
    expect(result.members).toEqual([{ publicId: "member_1234" }]);
  });

  it("shows member emails on public boards only to workspace members", async () => {
    vi.spyOn(cardRepo, "getWorkspaceAndCardIdByCardPublicId").mockResolvedValue(
      cardMeta("public") as never,
    );
    vi.spyOn(permissions, "hasPermission").mockResolvedValue(true);

    const result = await service.byId({
      cardPublicId: "card_1234567",
      userId: "user_2",
    });

    expect(result.members).toEqual(cardDetail.members);
  });

  it("hides member emails when the workspace doesn't show them", async () => {
    vi.spyOn(permissions, "canSeeMemberEmails").mockResolvedValue(false);

    const result = await service.byId({
      cardPublicId: "card_1234567",
      userId: "user_2",
    });

    expect(result.members).toEqual([{ publicId: "member_1234" }]);
  });

  it("rejects anonymous callers on private boards", async () => {
    await expect(
      service.byId({ cardPublicId: "card_1234567" }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("checks card:view and board access for signed-in callers on private boards", async () => {
    await service.byId({ cardPublicId: "card_1234567", userId: "user_2" });

    expect(permissions.assertPermission).toHaveBeenCalledWith(
      expect.anything(),
      "user_2",
      1,
      "card:view",
    );
    expect(permissions.assertBoardAccess).toHaveBeenCalled();
  });
});

describe("CardService.setCover", () => {
  const input = {
    cardPublicId: cardDetail.publicId,
    userId: "user_1",
    userName: "User",
    cover: {
      kind: "attachment" as const,
      attachmentPublicId: "att_12345678",
      size: "full" as const,
    },
  };

  it("checks board access before looking up an attachment", async () => {
    vi.spyOn(permissions, "assertBoardAccess").mockRejectedValue(
      new ForbiddenException(),
    );
    const getAttachment = vi.spyOn(
      cardAttachmentRepo,
      "getCoverCandidateByPublicId",
    );

    await expect(service.setCover(input)).rejects.toMatchObject({
      status: 403,
    });
    expect(getAttachment).not.toHaveBeenCalled();
  });

  it("rejects attachments from another card before loading previews", async () => {
    vi.spyOn(cardRepo, "getByPublicId").mockResolvedValue({
      id: 5,
      publicId: input.cardPublicId,
      coverColourCode: null,
      coverAttachment: null,
      coverSize: "normal",
    } as never);
    vi.spyOn(
      cardAttachmentRepo,
      "getCoverCandidateByPublicId",
    ).mockResolvedValue({ cardId: 6, deletedAt: null } as never);
    const readObject = vi.spyOn(sharedUtils, "getObjectMetadata");
    const updateCover = vi.spyOn(cardRepo, "updateCover");

    await expect(service.setCover(input)).rejects.toMatchObject({
      status: 400,
    });
    expect(readObject).not.toHaveBeenCalled();
    expect(updateCover).not.toHaveBeenCalled();
  });
});

describe("archived cards", () => {
  const archivedMeta = {
    ...cardMeta("public"),
    listPublicId: "list_1234567",
    archivedAt: new Date("2026-01-01T00:00:00.000Z"),
  };
  const fullCard = {
    id: 5,
    publicId: "card_1234567",
    list: { publicId: "list_1234567", name: "To do" },
  };
  const input = {
    cardPublicId: "card_1234567",
    userId: "user_1",
    userName: "Test",
  };
  const stubCard = (meta: unknown) =>
    vi
      .spyOn(cardRepo, "getWorkspaceAndCardIdByCardPublicId")
      .mockResolvedValue(meta as never);
  const sentEvent = () =>
    vi.mocked(webhook.sendWebhooksForWorkspace).mock.calls[0]?.[2].event;

  beforeEach(() => {
    vi.spyOn(cardRepo, "getByPublicId").mockResolvedValue(fullCard as never);
    stubCard(archivedMeta);
  });

  it("can't be read anonymously, even on a public board", async () => {
    const { cardPublicId } = input;

    await expect(service.byId({ cardPublicId })).rejects.toMatchObject({
      status: 401,
    });
    await expect(
      service.getActivities({ cardPublicId, limit: 10, order: "oldest" }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it.each([{ index: 0 }, { listPublicId: "list_1234567" }])(
    "can't be moved (%o)",
    async (move) => {
      const update = vi.spyOn(cardRepo, "update");
      const reorder = vi.spyOn(cardRepo, "reorder");

      await expect(
        service.update({ ...input, title: "New", ...move }),
      ).rejects.toMatchObject({ status: 400 });
      expect(update).not.toHaveBeenCalled();
      expect(reorder).not.toHaveBeenCalled();
    },
  );

  it("archives with card:edit, logs it and fires the webhook", async () => {
    stubDetail();
    stubCard(cardMeta());
    vi.spyOn(cardRepo, "archive").mockResolvedValue(true);

    expect(await service.archive(input)).toEqual({
      publicId: "card_1234567",
    });
    expect(permissions.assertCanEdit).toHaveBeenCalledWith(
      expect.anything(),
      "user_1",
      1,
      "card:edit",
      "user_1",
    );
    expect(permissions.assertBoardAccess).toHaveBeenCalled();
    expect(cardActivityRepo.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ type: "card.archived" }),
    );
    expect(sentEvent()).toBe("card.archived");
  });

  it("rejects archiving a template's card", async () => {
    stubCard({ ...cardMeta(), boardType: "template" });
    const archive = vi.spyOn(cardRepo, "archive");

    await expect(service.archive(input)).rejects.toMatchObject({ status: 400 });
    expect(archive).not.toHaveBeenCalled();
  });

  it("rejects archiving twice", async () => {
    vi.spyOn(cardRepo, "archive").mockResolvedValue(false);

    await expect(service.archive(input)).rejects.toMatchObject({ status: 400 });
    expect(cardActivityRepo.create).not.toHaveBeenCalled();
  });

  it("unarchives and returns the card", async () => {
    stubDetail();
    vi.spyOn(cardRepo, "unarchive").mockResolvedValue({
      id: 9,
      publicId: "list_7654321",
      name: "First",
    });

    expect(await service.unarchive(input)).toEqual({
      publicId: "card_1234567",
    });
    expect(permissions.assertCanEdit).toHaveBeenCalled();
    expect(cardActivityRepo.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ type: "card.unarchived", toListId: 9 }),
    );
    expect(sentEvent()).toBe("card.unarchived");
  });

  it("rejects unarchiving a card that isn't archived, or onto a board with no lists", async () => {
    vi.spyOn(cardRepo, "unarchive").mockResolvedValue(null);
    await expect(service.unarchive(input)).rejects.toMatchObject({
      status: 400,
    });

    stubCard(cardMeta());
    await expect(service.unarchive(input)).rejects.toMatchObject({
      status: 400,
    });
    expect(cardActivityRepo.create).not.toHaveBeenCalled();
  });

  it("can be deleted, which logs card.deleted", async () => {
    vi.spyOn(cardRepo, "softDelete").mockResolvedValue({} as never);

    await service.delete(input);

    expect(cardActivityRepo.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ type: "card.deleted" }),
    );
    expect(sentEvent()).toBe("card.deleted");
  });
});

describe("CardService.getActivities", () => {
  it("rejects anonymous callers on private boards", async () => {
    await expect(
      service.getActivities({
        cardPublicId: "card_1234567",
        limit: 10,
        order: "oldest",
      }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("passes the cursor through and returns the next one", async () => {
    vi.spyOn(cardRepo, "getWorkspaceAndCardIdByCardPublicId").mockResolvedValue(
      cardMeta("public") as never,
    );
    const paginated = vi
      .spyOn(cardActivityRepo, "getPaginatedActivities")
      .mockResolvedValue({ activities: [], nextCursor: "activity_123" });

    const result = await service.getActivities({
      cardPublicId: "card_1234567",
      limit: 5,
      cursor: "activity_999",
      order: "oldest",
    });

    expect(paginated).toHaveBeenCalledWith(expect.anything(), 5, {
      limit: 5,
      cursor: "activity_999",
      order: "oldest",
    });
    expect(result).toMatchObject({ nextCursor: "activity_123" });
  });

  it("hides emails from anonymous callers on public boards", async () => {
    vi.spyOn(cardRepo, "getWorkspaceAndCardIdByCardPublicId").mockResolvedValue(
      cardMeta("public") as never,
    );
    vi.spyOn(cardActivityRepo, "getPaginatedActivities").mockResolvedValue({
      activities: [
        {
          publicId: "activity_123",
          type: "card.created",
          createdAt: new Date("2026-01-01T00:00:00.000Z"),
          user: { id: "user_1", name: "Ann", email: "ann@x.com", image: null },
          member: {
            publicId: "member_1234",
            user: {
              id: "user_1",
              name: "Ann",
              email: "ann@x.com",
              image: null,
            },
          },
        },
      ],
      nextCursor: null,
    } as never);

    const result = await service.getActivities({
      cardPublicId: "card_1234567",
      limit: 5,
      order: "oldest",
    });

    expect(JSON.stringify(result)).not.toContain("ann@x.com");
  });

  it("rejects a cursor that no longer matches a row with 400", async () => {
    vi.spyOn(cardRepo, "getWorkspaceAndCardIdByCardPublicId").mockResolvedValue(
      cardMeta("public") as never,
    );
    vi.spyOn(cardActivityRepo, "getPaginatedActivities").mockRejectedValue(
      new InvalidCursorError(),
    );

    await expect(
      service.getActivities({
        cardPublicId: "card_1234567",
        limit: 5,
        cursor: "activity_999",
        order: "oldest",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe("CardService.create", () => {
  const input = {
    title: "Card",
    description: "",
    listPublicId: "list_1234567",
    labelPublicIds: [],
    memberPublicIds: [],
    position: "end" as const,
    userId: "user_1",
    userName: "Henry",
  };

  beforeEach(() => {
    stubDetail();
    vi.spyOn(listRepo, "getWorkspaceAndListIdByListPublicId").mockResolvedValue(
      list as never,
    );
  });

  it("rejects labels from another board before creating the card", async () => {
    vi.spyOn(labelRepo, "getAllByPublicIds").mockResolvedValue([
      { id: 1, boardId: 99 },
    ] as never);
    const create = vi.spyOn(cardRepo, "create");

    await expect(
      service.create({ ...input, labelPublicIds: ["label_123456"] }),
    ).rejects.toMatchObject({ status: 400 });
    expect(create).not.toHaveBeenCalled();
  });

  it("rejects members who are not on the board before creating the card", async () => {
    vi.spyOn(workspaceRepo, "getAllMembersByPublicIds").mockResolvedValue([
      { id: 3, publicId: "member_12345" },
    ] as never);
    vi.spyOn(permissions, "filterBoardAssignable").mockResolvedValue([]);
    const create = vi.spyOn(cardRepo, "create");

    await expect(
      service.create({ ...input, memberPublicIds: ["member_12345"] }),
    ).rejects.toMatchObject({ status: 400 });
    expect(create).not.toHaveBeenCalled();
  });

  it("creates the card and fires the webhook with the caller's name", async () => {
    vi.spyOn(cardRepo, "create").mockResolvedValue({
      id: 9,
      publicId: "card_new1234",
    } as never);

    const result = await service.create(input);

    expect(result.publicId).toBe("card_new1234");
    const payload = vi.mocked(webhook.sendWebhooksForWorkspace).mock
      .calls[0]?.[2] as { data: { card: object; user?: { name: string } } };
    expect(JSON.stringify(payload)).toContain("Henry");
    expect(payload.data.card).not.toHaveProperty("id");
  });
});

describe("CardService.update", () => {
  const existing = {
    id: 5,
    publicId: "card_1234567",
    title: "Old",
    description: null,
    dueDate: null,
    listId: 7,
    coverAttachment: null,
    coverColourCode: null,
    coverSize: "normal" as const,
    archivedAt: null,
    deletedAt: null,
    list: { publicId: "list_1234567", name: "To do" },
  };
  const updated = {
    id: 5,
    publicId: "card_1234567",
    title: "Old",
    description: null,
    dueDate: new Date("2026-04-01T00:00:00.000Z"),
  };

  beforeEach(() => {
    stubDetail();
    vi.spyOn(cardRepo, "getByPublicId").mockResolvedValue(existing);
  });

  it("rejects moving the card to a list in another workspace", async () => {
    vi.spyOn(listRepo, "getByPublicId").mockResolvedValue({
      ...list,
      workspaceId: 99,
    } as never);

    await expect(
      service.update({
        cardPublicId: "card_1234567",
        listPublicId: "list_other12",
        userId: "user_1",
        userName: "Henry",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it.each([
    { index: 0, afterCardPublicId: "card_other12" },
    { afterCardPublicId: "card_1234567" },
    { afterCardPublicId: "card_elsewhr" },
    { beforeCardPublicId: "card_missing" },
  ])("rejects an invalid slot %o before writing", async (slot) => {
    const cardsByPublicId: Record<string, typeof existing> = {
      card_1234567: existing,
      card_other12: { ...existing, id: 6 },
      card_elsewhr: { ...existing, id: 7, listId: 8 },
    };
    vi.spyOn(cardRepo, "getByPublicId").mockImplementation(
      (_db, publicId) => Promise.resolve(cardsByPublicId[publicId]),
    );
    const update = vi.spyOn(cardRepo, "update");
    const reorder = vi.spyOn(cardRepo, "reorder");

    await expect(
      service.update({
        cardPublicId: "card_1234567",
        title: "New",
        ...slot,
        userId: "user_1",
        userName: "Henry",
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(update).not.toHaveBeenCalled();
    expect(reorder).not.toHaveBeenCalled();
  });

  it("logs a due date added activity and returns the card", async () => {
    vi.spyOn(cardRepo, "update").mockResolvedValue(updated);

    const result = await service.update({
      cardPublicId: "card_1234567",
      dueDate: updated.dueDate,
      userId: "user_1",
      userName: "Henry",
    });

    expect(result).toEqual({ publicId: "card_1234567" });
    expect(cardActivityRepo.bulkCreate).toHaveBeenCalledWith(
      expect.anything(),
      [expect.objectContaining({ type: "card.updated.dueDate.added" })],
    );
  });

  it("unassigns members who are not on the destination board", async () => {
    vi.spyOn(listRepo, "getByPublicId").mockResolvedValue({
      ...list,
      id: 8,
      publicId: "list_other12",
      boardId: 3,
    } as never);
    vi.spyOn(cardRepo, "reorder").mockResolvedValue(updated);
    vi.spyOn(cardRepo, "getAssignees").mockResolvedValue([
      { id: 11 },
      { id: 12 },
    ] as never);
    vi.spyOn(permissions, "filterBoardAssignable").mockResolvedValue([
      { id: 11 },
    ] as never);
    const unassign = vi
      .spyOn(cardRepo, "hardDeleteCardMemberRelationship")
      .mockResolvedValue({ success: true });

    await service.update({
      cardPublicId: "card_1234567",
      listPublicId: "list_other12",
      userId: "user_1",
      userName: "Henry",
    });

    expect(unassign).toHaveBeenCalledTimes(1);
    expect(unassign).toHaveBeenCalledWith(expect.anything(), {
      cardId: 5,
      memberId: 12,
    });
  });
});

describe("CardService label add and remove", () => {
  beforeEach(() => {
    vi.spyOn(labelRepo, "getByPublicId").mockResolvedValue({ id: 4 } as never);
  });

  const input = {
    cardPublicId: "card_1234567",
    labelPublicId: "label_123456",
    userId: "user_1",
  };

  it("only records activity when the label actually changes", async () => {
    const activity = vi.spyOn(cardActivityRepo, "create");
    vi.spyOn(cardRepo, "createCardLabelRelationship")
      .mockResolvedValueOnce({ cardId: 5, labelId: 4 })
      .mockResolvedValueOnce(undefined);
    vi.spyOn(cardRepo, "hardDeleteCardLabelRelationship")
      .mockResolvedValueOnce({ cardId: 5, labelId: 4 })
      .mockResolvedValueOnce(undefined);

    await service.addLabel(input);
    await service.addLabel(input);
    await service.removeLabel(input);
    expect(await service.removeLabel(input)).toEqual({ success: true });

    expect(activity.mock.calls.map(([, row]) => row.type)).toEqual([
      "card.updated.label.added",
      "card.updated.label.removed",
    ]);
  });

  it("maps a label from another board to BAD_REQUEST", async () => {
    vi.spyOn(cardRepo, "createCardLabelRelationship").mockRejectedValue(
      new CardLabelBoardError("board_mismatch", 5, 4),
    );

    await expect(service.addLabel(input)).rejects.toMatchObject({
      status: 400,
    });
  });
});

describe("CardService.updateComment", () => {
  it("rejects a comment that belongs to another card", async () => {
    vi.spyOn(cardCommentRepo, "getByPublicId").mockResolvedValue({
      id: 1,
      cardId: 99,
    } as never);

    await expect(
      service.updateComment({
        cardPublicId: "card_1234567",
        commentPublicId: "comment_1234",
        comment: "hi",
        userId: "user_1",
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("CardService.getComment", () => {
  it("returns the comment after checking view access", async () => {
    vi.spyOn(cardCommentRepo, "getByPublicId").mockResolvedValue({
      id: 1,
      publicId: "comment_1234",
      comment: "Looks good",
      cardId: 5,
      createdBy: "user_1",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: null,
    });

    const result = await service.getComment({
      cardPublicId: "card_1234567",
      commentPublicId: "comment_1234",
      userId: "user_1",
    });

    expect(result).toEqual({
      publicId: "comment_1234",
      comment: "Looks good",
      createdBy: "user_1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: null,
    });
    expect(permissions.assertPermission).toHaveBeenCalledWith(
      expect.anything(),
      "user_1",
      1,
      "comment:view",
    );
  });

  it("checks board access before looking up the comment", async () => {
    vi.mocked(permissions.assertBoardAccess).mockRejectedValueOnce(
      new ForbiddenException(),
    );
    const lookup = vi.spyOn(cardCommentRepo, "getByPublicId");

    await expect(
      service.getComment({
        cardPublicId: "card_1234567",
        commentPublicId: "comment_1234",
        userId: "user_2",
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(lookup).not.toHaveBeenCalled();
  });

  it("throws NOT_FOUND for a comment on another card", async () => {
    vi.spyOn(cardCommentRepo, "getByPublicId").mockResolvedValue({
      id: 1,
      cardId: 99,
    } as never);

    await expect(
      service.getComment({
        cardPublicId: "card_1234567",
        commentPublicId: "comment_1234",
        userId: "user_1",
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("CardService.duplicate", () => {
  it("refuses to copy labels onto another board before creating the duplicate", async () => {
    vi.spyOn(listRepo, "getWorkspaceAndListIdByListPublicId").mockResolvedValue(
      { ...list, boardId: 3 } as never,
    );
    vi.spyOn(cardRepo, "getWithListAndMembersByPublicId").mockResolvedValue({
      labels: [{ publicId: "label_123456" }],
      members: [],
      checklists: [],
    } as never);
    vi.spyOn(labelRepo, "getAllByPublicIds").mockResolvedValue([
      { id: 4, boardId: 2 },
    ] as never);
    const create = vi.spyOn(cardRepo, "create");

    await expect(
      service.duplicate({
        cardPublicId: "card_1234567",
        listPublicId: "list_other12",
        copyLabels: true,
        copyMembers: false,
        copyChecklists: false,
        userId: "user_1",
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(create).not.toHaveBeenCalled();
  });
});

describe("attachment URLs", () => {
  it("are generated for each attachment on byId", async () => {
    vi.spyOn(cardRepo, "getWorkspaceAndCardIdByCardPublicId").mockResolvedValue(
      cardMeta("public") as never,
    );
    vi.spyOn(cardRepo, "getWithListAndMembersByPublicId").mockResolvedValue({
      ...cardDetail,
      attachments: [
        {
          publicId: "att_12345678",
          contentType: "image/png",
          s3Key: "k",
          originalFilename: "a.png",
          size: 1,
        },
      ],
    } as never);
    vi.spyOn(sharedUtils, "generateAttachmentUrl").mockResolvedValue(
      "https://signed/a.png",
    );

    const result = await service.byId({ cardPublicId: "card_1234567" });

    expect(result.attachments[0]?.url).toBe("https://signed/a.png");
  });
});

describe("paused members", () => {
  const pausedId = "pausedMember1";
  const mention = (id: string) =>
    `<p><span data-type="mention" data-id="${id}">@x</span></p>`;
  const createInput = {
    title: "Card",
    description: "",
    listPublicId: "list_1234567",
    labelPublicIds: [],
    memberPublicIds: [],
    position: "end" as const,
    userId: "user_1",
    userName: "Henry",
  };

  beforeEach(() => {
    stubDetail();
    vi.spyOn(listRepo, "getWorkspaceAndListIdByListPublicId").mockResolvedValue(
      list as never,
    );
    vi.spyOn(workspaceRepo, "getAllMembersByPublicIds").mockResolvedValue([
      { id: 21, publicId: pausedId, role: "member", status: "paused" },
    ] as never);
  });

  it("can't be assigned when creating a card", async () => {
    const create = vi
      .spyOn(cardRepo, "create")
      .mockResolvedValue({ id: 9, publicId: "card_new1234" } as never);

    await expect(
      service.create({ ...createInput, memberPublicIds: [pausedId] }),
    ).rejects.toMatchObject({ status: 400 });
    expect(create).not.toHaveBeenCalled();
  });

  it("can't be newly mentioned in a card description", async () => {
    const create = vi
      .spyOn(cardRepo, "create")
      .mockResolvedValue({ id: 9, publicId: "card_new1234" } as never);

    await expect(
      service.create({ ...createInput, description: mention(pausedId) }),
    ).rejects.toMatchObject({ status: 400 });
    expect(create).not.toHaveBeenCalled();
  });

  it("can't be newly mentioned in a comment", async () => {
    const create = vi
      .spyOn(cardCommentRepo, "create")
      .mockResolvedValue({ id: 1, comment: "" } as never);

    await expect(
      service.addComment({
        cardPublicId: "card_1234567",
        comment: mention(pausedId),
        userId: "user_1",
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(create).not.toHaveBeenCalled();
  });

  it("keep an existing mention when a comment is edited", async () => {
    vi.spyOn(cardCommentRepo, "getByPublicId").mockResolvedValue({
      id: 1,
      cardId: 5,
      createdBy: "user_1",
      comment: mention(pausedId),
    } as never);
    const update = vi
      .spyOn(cardCommentRepo, "update")
      .mockResolvedValue({ id: 1, publicId: "comment_1234" } as never);

    await service.updateComment({
      cardPublicId: "card_1234567",
      commentPublicId: "comment_1234",
      comment: `${mention(pausedId)}<p>edited</p>`,
      userId: "user_1",
    });

    expect(update).toHaveBeenCalled();
    expect(workspaceRepo.getAllMembersByPublicIds).not.toHaveBeenCalled();
  });

  it("can't be newly mentioned when editing a description", async () => {
    vi.spyOn(cardRepo, "getByPublicId").mockResolvedValue({
      id: 5,
      publicId: "card_1234567",
      title: "Card",
      description: null,
      dueDate: null,
      listId: 7,
      archivedAt: null,
      deletedAt: null,
      list: { publicId: "list_1234567", name: "To do" },
      coverAttachment: null,
      coverColourCode: null,
      coverSize: "normal" as const,
    });
    const update = vi
      .spyOn(cardRepo, "update")
      .mockResolvedValue({ id: 5, publicId: "card_1234567" } as never);

    await expect(
      service.update({
        cardPublicId: "card_1234567",
        description: mention(pausedId),
        userId: "user_1",
        userName: "Henry",
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(update).not.toHaveBeenCalled();
  });

  it("can't be assigned to a card, but can still be removed", async () => {
    vi.spyOn(workspaceRepo, "getMemberByPublicId").mockResolvedValue({
      id: 21,
      role: "member",
      status: "paused",
    } as never);
    const add = vi
      .spyOn(cardRepo, "createCardMemberRelationship")
      .mockResolvedValue({ success: true });
    const remove = vi
      .spyOn(cardRepo, "hardDeleteCardMemberRelationship")
      .mockResolvedValue({ success: true });
    const input = {
      cardPublicId: "card_1234567",
      workspaceMemberPublicId: pausedId,
      userId: "user_1",
    };

    await expect(service.addMember(input)).rejects.toMatchObject({
      status: 400,
    });
    expect(add).not.toHaveBeenCalled();

    await expect(service.removeMember(input)).resolves.toEqual({
      success: true,
    });
    expect(remove).toHaveBeenCalled();
  });

  it("aren't copied onto a duplicated card", async () => {
    vi.spyOn(cardRepo, "getWithListAndMembersByPublicId").mockResolvedValue({
      title: "Card",
      description: null,
      dueDate: null,
      labels: [],
      members: [{ publicId: "activeMember1" }, { publicId: pausedId }],
      checklists: [],
    } as never);
    vi.spyOn(workspaceRepo, "getAllMembersByPublicIds").mockResolvedValue([
      { id: 20, publicId: "activeMember1", role: "member", status: "active" },
      { id: 21, publicId: pausedId, role: "member", status: "paused" },
    ] as never);
    vi.spyOn(cardRepo, "create").mockResolvedValue({
      id: 9,
      publicId: "card_new1234",
    } as never);
    const copyMembers = vi
      .spyOn(cardRepo, "bulkCreateCardWorkspaceMemberRelationships")
      .mockResolvedValue([] as never);

    await service.duplicate({
      cardPublicId: "card_1234567",
      listPublicId: "list_1234567",
      copyLabels: false,
      copyMembers: true,
      copyChecklists: false,
      userId: "user_1",
    });

    expect(copyMembers.mock.calls[0]?.[1]).toEqual([
      { cardId: 9, workspaceMemberId: 20 },
    ]);
  });
});
