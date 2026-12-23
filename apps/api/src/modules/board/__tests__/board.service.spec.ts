import { ForbiddenException } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as boardRepo from "@kan/db/repository/board.repo";
import * as boardLabelRepo from "@kan/db/repository/boardLabel.repo";
import * as cardRepo from "@kan/db/repository/card.repo";
import * as activityRepo from "@kan/db/repository/cardActivity.repo";
import * as cardAttachmentRepo from "@kan/db/repository/cardAttachment.repo";
import * as labelRepo from "@kan/db/repository/label.repo";
import * as listRepo from "@kan/db/repository/list.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import * as avatarUrls from "@kan/server/utils/avatarUrls";
import * as permissions from "@kan/server/utils/permissions";
import * as sharedUtils from "@kan/shared/utils";

import { BoardService } from "../board.service.js";

const board = {
  id: 2,
  workspaceId: 1,
  createdBy: "user_1",
  type: "regular",
  visibility: "private",
  deletedAt: null,
};

const card = (dueDate: Date | null) => ({
  publicId: "card_1",
  title: "Card",
  dueDate,
  memberPublicIds: ["m2"],
  summary: undefined,
});

let service: BoardService;

const boardSummary = {
  publicId: "board_12345",
  name: "Roadmap",
  slug: "roadmap",
  visibility: "private" as const,
  isArchived: false,
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(boardRepo, "getSummaryByPublicId").mockResolvedValue(boardSummary);
  vi.spyOn(permissions, "assertPermission").mockResolvedValue(undefined);
  vi.spyOn(permissions, "assertBoardAccess").mockResolvedValue(undefined);
  vi.spyOn(permissions, "canSeeMemberEmails").mockResolvedValue(true);
  vi.spyOn(permissions, "assertCanEdit").mockResolvedValue(undefined);
  vi.spyOn(permissions, "assertCanDelete").mockResolvedValue(undefined);
  vi.spyOn(
    boardRepo,
    "getWorkspaceAndBoardIdByBoardPublicId",
  ).mockResolvedValue(board as never);
  vi.spyOn(avatarUrls, "createAvatarUrlResolver").mockReturnValue(
    vi.fn((key: string) => Promise.resolve(`signed:${key}`)),
  );
  service = new BoardService();
});

describe("BoardService.coverUrls", () => {
  const input: Parameters<BoardService["coverUrls"]>[0] = {
    boardPublicId: "board_123456",
    attachmentPublicIds: ["att_12345678", "att_12345679"],
    widths: [320, 640, 320],
  };

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("requires authentication on a private board before reading storage", async () => {
    vi.spyOn(boardRepo, "getCoverAccessByPublicId").mockResolvedValue(
      board as never,
    );
    const selectAttachments = vi.spyOn(
      cardAttachmentRepo,
      "getSelectedCoverAttachmentsByBoardPublicId",
    );

    await expect(service.coverUrls(input)).rejects.toMatchObject({
      status: 401,
    });
    expect(selectAttachments).not.toHaveBeenCalled();
  });

  it("only signs available sizes for selected covers on the public board", async () => {
    vi.stubEnv("NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME", "attachments");
    vi.spyOn(boardRepo, "getCoverAccessByPublicId").mockResolvedValue({
      ...board,
      visibility: "public",
    } as never);
    vi.spyOn(
      cardAttachmentRepo,
      "getSelectedCoverAttachmentsByBoardPublicId",
    ).mockResolvedValue([{ publicId: "att_12345678" }]);
    const metadata = vi
      .spyOn(sharedUtils, "getObjectMetadata")
      .mockResolvedValueOnce({ contentType: "image/webp", contentLength: 300 })
      .mockResolvedValueOnce(null);
    const generateUrl = vi
      .spyOn(sharedUtils, "generateAttachmentUrl")
      .mockResolvedValue("https://signed.example/320.webp");

    await expect(service.coverUrls(input)).resolves.toEqual({
      att_12345678: [{ width: 320, url: "https://signed.example/320.webp" }],
      att_12345679: [],
    });
    expect(metadata).toHaveBeenCalledTimes(2);
    expect(generateUrl).toHaveBeenCalledTimes(1);
    expect(permissions.assertPermission).not.toHaveBeenCalled();
  });

  const archivedCovers = (
    visibility: string,
    granted: string[],
    boardAccess = true,
  ) => {
    vi.stubEnv("NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME", "attachments");
    vi.spyOn(boardRepo, "getCoverAccessByPublicId").mockResolvedValue({
      ...board,
      visibility,
    } as never);
    const selectAttachments = vi
      .spyOn(cardAttachmentRepo, "getSelectedCoverAttachmentsByBoardPublicId")
      .mockResolvedValue([]);
    const hasPermission = vi
      .spyOn(permissions, "hasPermission")
      .mockImplementation((_db, _userId, _workspaceId, permission) =>
        Promise.resolve(granted.includes(permission)),
      );
    vi.spyOn(permissions, "assertPermission").mockImplementation(
      (_db, _userId, _workspaceId, permission) =>
        granted.includes(permission)
          ? Promise.resolve()
          : Promise.reject(new ForbiddenException()),
    );
    vi.spyOn(permissions, "hasBoardAccess").mockResolvedValue(boardAccess);

    return {
      hasPermission,
      includeArchived: () =>
        selectAttachments.mock.lastCall?.[1].includeArchived,
    };
  };

  it("leaves archived covers out on a public board for a caller who is signed out or has no board access", async () => {
    const signedOut = archivedCovers("public", ["board:view", "card:view"]);
    await service.coverUrls(input);
    expect(signedOut.includeArchived()).toBe(false);
    expect(signedOut.hasPermission).not.toHaveBeenCalled();

    const noBoardAccess = archivedCovers(
      "public",
      ["board:view", "card:view"],
      false,
    );
    await service.coverUrls({ ...input, userId: "user_2" });
    expect(noBoardAccess.includeArchived()).toBe(false);
  });

  it.each(["public", "private"])(
    "leaves archived covers out on a %s board for a member who has board:view but lacks card:view",
    async (visibility) => {
      const { hasPermission, includeArchived } = archivedCovers(visibility, [
        "board:view",
      ]);

      await service.coverUrls({ ...input, userId: "user_1" });

      expect(includeArchived()).toBe(false);
      expect(hasPermission).toHaveBeenCalledWith(
        expect.anything(),
        "user_1",
        board.workspaceId,
        "card:view",
      );
    },
  );

  it.each(["public", "private"])(
    "keeps archived covers on a %s board for a member with card:view and board access",
    async (visibility) => {
      const { includeArchived } = archivedCovers(visibility, [
        "board:view",
        "card:view",
      ]);

      await service.coverUrls({ ...input, userId: "user_1" });

      expect(includeArchived()).toBe(true);
    },
  );
});

describe("BoardService.byId", () => {
  it("checks access, offers only board-assignable members and returns ISO due dates", async () => {
    const members = [{ publicId: "m1", user: null }];
    vi.spyOn(boardRepo, "getByPublicId").mockResolvedValue({
      workspace: { publicId: "ws", members },
      members: [{ publicId: "m2", user: { image: "avatars/m2.jpg" } }],
      lists: [
        { publicId: "l1", cards: [card(new Date("2026-02-01T00:00:00.000Z"))] },
      ],
    } as never);
    const filter = vi
      .spyOn(permissions, "filterBoardAssignable")
      .mockResolvedValue([] as never);

    const result = await service.byId({
      boardPublicId: "board_123456",
      cardView: "full",
      userId: "user_1",
    });

    expect(permissions.assertBoardAccess).toHaveBeenCalledWith(
      expect.anything(),
      "user_1",
      board,
    );
    expect(filter).toHaveBeenCalledWith(expect.anything(), board, members);
    expect(result.workspace.members).toEqual([]);
    expect(result.lists[0]?.cards[0]?.dueDate).toBe("2026-02-01T00:00:00.000Z");
    expect(result.members[0]?.user?.image).toBe("signed:avatars/m2.jpg");
  });

  it("hides member emails when the workspace doesn't show them", async () => {
    vi.spyOn(permissions, "canSeeMemberEmails").mockResolvedValue(false);
    const member = {
      publicId: "m1",
      email: "jo@kan.bn",
      user: { name: "Jo", email: "jo@kan.bn", image: null },
    };
    vi.spyOn(boardRepo, "getByPublicId").mockResolvedValue({
      workspace: { publicId: "ws", members: [member] },
      members: [member],
      lists: [],
    } as never);
    vi.spyOn(permissions, "filterBoardAssignable").mockResolvedValue([
      member,
    ] as never);

    const result = await service.byId({
      boardPublicId: "board_123456",
      cardView: "summary",
      userId: "user_1",
    });

    const hidden = { publicId: "m1", user: { name: "Jo", image: null } };
    expect(result.members).toEqual([hidden]);
    expect(result.workspace.members).toEqual([hidden]);
  });

  it("throws NOT_FOUND for an unknown board", async () => {
    vi.spyOn(
      boardRepo,
      "getWorkspaceAndBoardIdByBoardPublicId",
    ).mockResolvedValue(undefined);

    await expect(
      service.byId({
        boardPublicId: "missing_1234",
        cardView: "full",
        userId: "user_1",
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("BoardService.bySlug", () => {
  beforeEach(() => {
    vi.spyOn(workspaceRepo, "getBySlugWithBoards").mockResolvedValue({
      id: 1,
    } as never);
  });

  it("returns 404 instead of null when the public board does not exist", async () => {
    vi.spyOn(boardRepo, "getBySlug").mockResolvedValue(null);

    await expect(
      service.bySlug({ workspaceSlug: "acme", boardSlug: "roadmap" }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("returns ISO due dates", async () => {
    vi.spyOn(boardRepo, "getBySlug").mockResolvedValue({
      lists: [{ cards: [card(null)] }],
    } as never);

    const result = await service.bySlug({
      workspaceSlug: "acme",
      boardSlug: "roadmap",
    });

    expect(result.lists[0]?.cards[0]?.dueDate).toBeNull();
  });
});

describe("BoardService.create", () => {
  beforeEach(() => {
    vi.spyOn(workspaceRepo, "getByPublicId").mockResolvedValue({
      id: 1,
      publicId: "workspace_12345",
    } as never);
    vi.spyOn(boardRepo, "isSlugUnique").mockResolvedValue(true);
  });

  it("creates lists and labels for a new board, requiring board:create", async () => {
    vi.spyOn(boardRepo, "create").mockResolvedValue({
      id: 9,
      publicId: "board_new",
      name: "Roadmap",
    });
    const lists = vi
      .spyOn(listRepo, "bulkCreate")
      .mockResolvedValue([] as never);
    const labels = vi
      .spyOn(labelRepo, "bulkCreate")
      .mockResolvedValue([] as never);

    await service.create({
      name: "Roadmap",
      workspacePublicId: "workspace_12345",
      lists: ["To do", "Done"],
      labels: ["Bug"],
      userId: "user_1",
    });

    expect(permissions.assertPermission).toHaveBeenCalledWith(
      expect.anything(),
      "user_1",
      1,
      "board:create",
    );
    expect(lists.mock.calls[0]?.[1].map((l) => l.name)).toEqual([
      "To do",
      "Done",
    ]);
    expect(labels.mock.calls[0]?.[1][0]).toMatchObject({ name: "Bug" });
  });

  it("refuses to copy a source board from another workspace", async () => {
    vi.spyOn(boardRepo, "getByPublicId").mockResolvedValue({
      workspace: { publicId: "workspace_other" },
    } as never);
    vi.spyOn(workspaceRepo, "getByPublicId").mockImplementation(((
      _db: unknown,
      publicId: string,
    ) =>
      Promise.resolve({
        id: publicId === "workspace_other" ? 99 : 1,
      })) as never);
    const snapshot = vi.spyOn(boardRepo, "createFromSnapshot");

    await expect(
      service.create({
        name: "Copy",
        workspacePublicId: "workspace_12345",
        lists: [],
        labels: [],
        sourceBoardPublicId: "board_source1",
        userId: "user_1",
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(permissions.assertBoardAccess).toHaveBeenCalled();
    expect(snapshot).not.toHaveBeenCalled();
  });
});

describe("BoardService.update", () => {
  it("handles a favourite-only update without touching the board", async () => {
    const favourite = vi
      .spyOn(boardRepo, "addUserFavorite")
      .mockResolvedValue(undefined as never);
    const update = vi.spyOn(boardRepo, "update");

    const result = await service.update({
      boardPublicId: "board_123456",
      favorite: true,
      userId: "user_1",
    });

    expect(result).toEqual(boardSummary);
    expect(favourite).toHaveBeenCalledWith(expect.anything(), "user_1", 2);
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects a slug that is already taken", async () => {
    vi.spyOn(boardRepo, "isBoardSlugAvailable").mockResolvedValue(false);

    await expect(
      service.update({
        boardPublicId: "board_123456",
        slug: "taken",
        userId: "user_1",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("sets board labels within the board's workspace", async () => {
    const setForBoard = vi
      .spyOn(boardLabelRepo, "setForBoard")
      .mockResolvedValue(true);

    const result = await service.update({
      boardPublicId: "board_123456",
      labelPublicIds: ["blabel_12345"],
      userId: "user_1",
    });

    expect(result).toEqual(boardSummary);
    expect(setForBoard).toHaveBeenCalledWith(expect.anything(), {
      boardId: 2,
      workspaceId: 1,
      publicIds: ["blabel_12345"],
    });
  });

  it("rejects board labels from another workspace", async () => {
    vi.spyOn(boardLabelRepo, "setForBoard").mockResolvedValue(false);

    await expect(
      service.update({
        boardPublicId: "board_123456",
        labelPublicIds: ["other_123456"],
        userId: "user_1",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe("BoardService.delete", () => {
  it("soft deletes the board, its lists and cards, and logs card deleted activity", async () => {
    vi.spyOn(boardRepo, "getWithListIdsByPublicId").mockResolvedValue({
      ...board,
      lists: [{ id: 5 }],
    } as never);
    vi.spyOn(boardRepo, "softDelete").mockResolvedValue(undefined);
    vi.spyOn(listRepo, "softDeleteAllByBoardId").mockResolvedValue([] as never);
    vi.spyOn(cardRepo, "softDeleteAllByListIds").mockResolvedValue([
      { id: 7 },
    ] as never);
    const activities = vi
      .spyOn(activityRepo, "bulkCreate")
      .mockResolvedValue(undefined as never);

    expect(
      await service.delete({ boardPublicId: "board_123456", userId: "user_1" }),
    ).toEqual({ success: true });
    expect(activities).toHaveBeenCalledWith(expect.anything(), [
      { type: "card.deleted", createdBy: "user_1", cardId: 7 },
    ]);
  });
});

describe("BoardService.move", () => {
  const movable = {
    ...board,
    slug: "roadmap",
    name: "Roadmap",
    isArchived: false,
  };

  it.each([
    [{ ...movable, type: "template" }, 400],
    [{ ...movable, isArchived: true }, 400],
  ])("rejects moving %o", async (source, status) => {
    vi.spyOn(boardRepo, "getBoardForMove").mockResolvedValue(source as never);

    await expect(
      service.move({
        boardPublicId: "board_123456",
        targetWorkspacePublicId: "workspace_target",
        userId: "user_1",
      }),
    ).rejects.toMatchObject({ status });
  });

  it("rejects a deleted target workspace", async () => {
    vi.spyOn(boardRepo, "getBoardForMove").mockResolvedValue(movable as never);
    vi.spyOn(workspaceRepo, "getByPublicId").mockResolvedValue({
      id: 3,
      deletedAt: new Date(),
    } as never);

    await expect(
      service.move({
        boardPublicId: "board_123456",
        targetWorkspacePublicId: "workspace_target",
        userId: "user_1",
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("requires board:create in the target workspace before moving", async () => {
    vi.spyOn(boardRepo, "getBoardForMove").mockResolvedValue(movable as never);
    vi.spyOn(workspaceRepo, "getByPublicId").mockResolvedValue({
      id: 3,
      deletedAt: null,
    } as never);
    vi.spyOn(permissions, "assertPermission").mockRejectedValue(
      new ForbiddenException(),
    );
    const moveRepo = vi.spyOn(boardRepo, "moveToWorkspace");

    await expect(
      service.move({
        boardPublicId: "board_123456",
        targetWorkspacePublicId: "workspace_target",
        userId: "user_1",
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(permissions.assertPermission).toHaveBeenCalledWith(
      expect.anything(),
      "user_1",
      3,
      "board:create",
    );
    expect(moveRepo).not.toHaveBeenCalled();
  });
});
