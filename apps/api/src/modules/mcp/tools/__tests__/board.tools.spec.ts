import type { TestingModule } from "@nestjs/testing";
import type { z } from "zod";
import { NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { MCP_TOOL_METADATA_KEY } from "@rekog/mcp-nest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BoardService } from "../../../board/board.service.js";
import { WorkspaceService } from "../../../workspace/workspace.service.js";
import { BoardTools } from "../board.tools.js";
import { WorkspaceTools } from "../workspace.tools.js";

const mockBoardService = { all: vi.fn(), byId: vi.fn(), bySlug: vi.fn() };
const mockWorkspaceService = { all: vi.fn() };
const user = { id: "user_1", email: "henry@kan.bn" };
const workspaceRow = (publicId: string, name: string) => ({
  id: 7,
  publicId,
  name,
  description: null,
  slug: name.toLowerCase(),
  plan: "free",
  weekStartDay: 1,
  cardPrefix: "ACM",
  deletedAt: null,
});
const { id: _acmeId, ...acme } = workspaceRow("ws_acme12345", "Acme");

let boardTools: BoardTools;
let workspaceTools: WorkspaceTools;

beforeEach(async () => {
  vi.clearAllMocks();
  mockWorkspaceService.all.mockResolvedValue([
    { role: "admin", workspace: workspaceRow("ws_acme12345", "Acme") },
    { role: "member", workspace: workspaceRow("ws_other1234", "Other") },
  ]);

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      BoardTools,
      WorkspaceTools,
      { provide: BoardService, useValue: mockBoardService },
      { provide: WorkspaceService, useValue: mockWorkspaceService },
    ],
  }).compile();

  boardTools = module.get(BoardTools);
  workspaceTools = module.get(WorkspaceTools);
});

describe("find_workspace_by_name", () => {
  it("matches case-insensitively", async () => {
    await expect(
      workspaceTools.findWorkspaceByName({ name: "ACME" }, undefined, {
        user,
      }),
    ).resolves.toEqual(acme);
  });

  it("lists the available workspaces when there's no match", async () => {
    await expect(
      workspaceTools.findWorkspaceByName({ name: "Nope" }, undefined, {
        user,
      }),
    ).rejects.toThrow(
      new NotFoundException(
        'No workspace named "Nope". Available workspaces: Acme, Other',
      ),
    );
  });
});

describe("find_board_by_name", () => {
  it("resolves the workspace, then the board, by name", async () => {
    const roadmap = {
      publicId: "board_123456",
      name: "Roadmap",
      favorite: false,
      lists: [],
      labels: [],
      boardLabels: [],
    };
    mockBoardService.all.mockResolvedValue([{ ...roadmap, id: 3 }]);

    await expect(
      boardTools.findBoardByName(
        { workspaceName: "acme", boardName: "roadmap" },
        undefined,
        { user },
      ),
    ).resolves.toEqual(roadmap);
    expect(mockBoardService.all).toHaveBeenCalledWith({
      workspacePublicId: acme.publicId,
      userId: user.id,
    });
  });

  it("lists the available boards when there's no match", async () => {
    mockBoardService.all.mockResolvedValue([
      { publicId: "board_123456", name: "Roadmap" },
    ]);

    await expect(
      boardTools.findBoardByName(
        { workspaceName: "Acme", boardName: "Bugs" },
        undefined,
        { user },
      ),
    ).rejects.toThrow(
      'No board named "Bugs" in workspace "Acme". Available boards: Roadmap',
    );
  });
});

describe("get_board", () => {
  it("passes the filters through to the board service", async () => {
    mockBoardService.byId.mockResolvedValue({
      id: 3,
      publicId: "board_123456",
      name: "Roadmap",
      slug: "roadmap",
      visibility: "private",
      isArchived: false,
      favorite: false,
      assignedMemberPublicIds: [],
      workspace: {
        id: 7,
        publicId: acme.publicId,
        cardPrefix: "ACM",
        members: [],
      },
      labels: [],
      members: [],
      lists: [],
      allLists: [],
    });

    const board = await boardTools.getBoard(
      {
        boardPublicId: "board_123456",
        labelPublicIds: ["label_123456"],
        memberPublicIds: ["member_12345"],
        listPublicIds: ["list_1234567"],
        dueDateFilters: ["overdue"],
      },
      undefined,
      { user },
    );

    expect(mockBoardService.byId).toHaveBeenCalledWith({
      boardPublicId: "board_123456",
      labels: ["label_123456"],
      members: ["member_12345"],
      lists: ["list_1234567"],
      dueDateFilters: ["overdue"],
      cardView: "full",
      userId: user.id,
    });
    expect(board).not.toHaveProperty("id");
    expect(board.workspace).not.toHaveProperty("id");
  });
});

describe("priority filter", () => {
  const parametersOf = (name: "getBoard" | "getBoardBySlug") =>
    (
      Reflect.getMetadata(
        MCP_TOOL_METADATA_KEY,
        Object.getOwnPropertyDescriptor(BoardTools.prototype, name)
          ?.value as object,
      ) as {
        parameters: z.ZodType;
      }
    ).parameters;

  it("get_board passes the priorities to the board service", async () => {
    mockBoardService.byId.mockResolvedValue({
      publicId: "board_123456",
      name: "Roadmap",
      slug: "roadmap",
      visibility: "private",
      isArchived: false,
      favorite: false,
      assignedMemberPublicIds: [],
      workspace: { publicId: "ws_acme12345", cardPrefix: "ACM", members: [] },
      labels: [],
      members: [],
      lists: [],
      allLists: [],
    });

    await boardTools.getBoard(
      { boardPublicId: "board_123456", priorities: ["urgent", "none"] },
      undefined,
      { user },
    );

    expect(mockBoardService.byId).toHaveBeenCalledWith(
      expect.objectContaining({ priorities: ["urgent", "none"] }),
    );
  });

  it("get_board_by_slug passes the priorities to the board service", async () => {
    mockBoardService.bySlug.mockResolvedValue({
      publicId: "board_123456",
      name: "Roadmap",
      slug: "roadmap",
      visibility: "public",
      workspace: { publicId: "ws_acme12345", name: "Acme", slug: "acme" },
      labels: [],
      lists: [],
      allLists: [],
    });

    await boardTools.getBoardBySlug(
      { workspaceSlug: "acme", boardSlug: "roadmap", priorities: ["low"] },
      undefined,
      { user },
    );

    expect(mockBoardService.bySlug).toHaveBeenCalledWith(
      expect.objectContaining({ priorities: ["low"] }),
    );
  });

  it.each([
    ["get_board", "getBoard", { boardPublicId: "board_123456" }],
    [
      "get_board_by_slug",
      "getBoardBySlug",
      { workspaceSlug: "acme", boardSlug: "roadmap" },
    ],
  ] as const)(
    "%s only accepts the four priorities and none",
    (_name, method, base) => {
      const parameters = parametersOf(method);

      expect(
        parameters.safeParse({
          ...base,
          priorities: ["urgent", "high", "medium", "low", "none"],
        }).success,
      ).toBe(true);
      expect(
        parameters.safeParse({ ...base, priorities: ["critical"] }).success,
      ).toBe(false);
    },
  );
});
