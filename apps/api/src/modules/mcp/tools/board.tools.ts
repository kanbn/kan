import { NotFoundException, UseFilters } from "@nestjs/common";
import { Ctx, Payload } from "@nestjs/microservices";
import {
  McpController,
  McpExceptionFilter,
  McpRawRequest,
  Tool,
} from "@rekog/mcp-nest";
import { z } from "zod";

import { CARD_PRIORITY_FILTER_VALUES } from "@kan/shared/constants";

import { BoardService } from "../../board/board.service.js";
import {
  ArchivedCardsDto,
  ArchivedCardsQuerySchema,
  BoardBySlugDto,
  BoardCreateResponseDto,
  BoardDetailDto,
  BoardListResponseDto,
  BoardListResponseSchema,
  BoardUpdateResponseDto,
  CreateBoardSchema,
  MoveBoardSchema,
  SuccessResponseDto,
  UpdateBoardSchema,
} from "../../board/dto/board.dto.js";
import { WorkspaceService } from "../../workspace/workspace.service.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import {
  boardPublicId,
  workspacePublicId,
  workspaceSlug,
} from "./public-ids.js";
import { findWorkspaceByName } from "./workspace.tools.js";

const ListBoardsSchema = z.object({
  workspacePublicId,
  type: z
    .enum(["regular", "template"])
    .optional()
    .describe(
      "'regular' for boards (default), 'template' for board templates.",
    ),
  archived: z
    .boolean()
    .optional()
    .describe("List archived boards instead of active ones."),
});

const BoardIdSchema = z.object({ boardPublicId });

const dueDateFilterSchema = z.enum([
  "overdue",
  "today",
  "tomorrow",
  "next-week",
  "next-month",
  "no-due-date",
]);

const prioritiesFilterSchema = z
  .array(z.enum(CARD_PRIORITY_FILTER_VALUES))
  .optional()
  .describe(
    "Only return cards with any of these priorities: urgent, high, medium, low, or none for cards without a priority.",
  );

const GetBoardSchema = BoardIdSchema.extend({
  labelPublicIds: z
    .array(z.string().min(12))
    .optional()
    .describe(
      "Only return cards with any of these labels. Get label public IDs from get_board.",
    ),
  memberPublicIds: z
    .array(z.string().min(12))
    .optional()
    .describe(
      "Only return cards assigned to any of these workspace members. Get their public IDs from get_workspace.",
    ),
  listPublicIds: z
    .array(z.string().min(12))
    .optional()
    .describe("Only return these lists. Get list public IDs from get_board."),
  dueDateFilters: z
    .array(dueDateFilterSchema)
    .optional()
    .describe(
      "Only return cards matching any of these due dates, e.g. ['overdue'] for overdue cards.",
    ),
  priorities: prioritiesFilterSchema,
});

const BoardNameSchema = z.object({
  workspaceName: z
    .string()
    .min(1)
    .describe("Workspace name (case-insensitive)."),
  boardName: z.string().min(1).describe("Board name (case-insensitive)."),
});

const BoardSlugSchema = z.object({
  workspaceSlug,
  boardSlug: z.string().min(1).describe("The board's URL slug."),
  priorities: prioritiesFilterSchema,
});

const CreateBoardWithWorkspaceSchema = CreateBoardSchema.extend({
  workspacePublicId,
});

const ArchivedCardsWithBoardSchema = ArchivedCardsQuerySchema.extend(
  BoardIdSchema.shape,
);
const UpdateBoardWithIdSchema = UpdateBoardSchema.extend(BoardIdSchema.shape);

const MoveBoardWithIdSchema = MoveBoardSchema.extend(BoardIdSchema.shape);

type McpRequest = { user?: unknown } | undefined;

@UseFilters(McpExceptionFilter)
@McpController()
export class BoardTools {
  constructor(
    private readonly boardService: BoardService,
    private readonly workspaceService: WorkspaceService,
  ) {}

  @Tool({
    name: "list_boards",
    description:
      "List the boards in a workspace that the current user can see. Requires the workspace publicId; use find_workspace_by_name first if you only know its name.",
    parameters: ListBoardsSchema,
  })
  @McpResponse(BoardListResponseDto)
  async listBoards(
    @Payload() args: z.infer<typeof ListBoardsSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return {
      results: await this.boardService.all({ ...args, userId: user.id }),
    };
  }

  @Tool({
    name: "get_board",
    description:
      "Get a board with its lists and cards. Optionally filter cards by label, member, list, due date or priority, e.g. dueDateFilters ['overdue'] for overdue cards or priorities ['urgent', 'high'] for the most important ones.",
    parameters: GetBoardSchema,
  })
  @McpResponse(BoardDetailDto)
  async getBoard(
    @Payload() args: z.infer<typeof GetBoardSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardService.byId({
      boardPublicId: args.boardPublicId,
      labels: args.labelPublicIds,
      members: args.memberPublicIds,
      lists: args.listPublicIds,
      dueDateFilters: args.dueDateFilters,
      priorities: args.priorities,
      cardView: "full",
      userId: user.id,
    });
  }

  @Tool({
    name: "find_board_by_name",
    description:
      "Find a board by workspace name and board name (both case-insensitive) and return it with its publicId. Use this when you only know names.",
    parameters: BoardNameSchema,
  })
  @McpResponse(BoardListResponseSchema.shape.results.element)
  async findBoardByName(
    @Payload() args: z.infer<typeof BoardNameSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    const workspace = await findWorkspaceByName(
      this.workspaceService,
      user.id,
      args.workspaceName,
    );
    const boards = await this.boardService.all({
      workspacePublicId: workspace.publicId,
      userId: user.id,
    });
    const board = boards.find(
      (b) => b.name.toLowerCase() === args.boardName.toLowerCase(),
    );
    if (!board)
      throw new NotFoundException(
        `No board named "${args.boardName}" in workspace "${workspace.name}". Available boards: ${boards.map((b) => b.name).join(", ")}`,
      );
    return board;
  }

  @Tool({
    name: "get_board_by_slug",
    description:
      "Get a public board by its workspace slug and board slug, e.g. from a kan.bn/<workspace>/<board> link. Only works for boards with public visibility. Optionally filter cards by priority.",
    parameters: BoardSlugSchema,
  })
  @McpResponse(BoardBySlugDto)
  async getBoardBySlug(
    @Payload() args: z.infer<typeof BoardSlugSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    requireMcpUser(rawRequest);
    return this.boardService.bySlug(args);
  }

  @Tool({
    name: "create_board",
    description:
      "Create a board in a workspace with initial lists and labels, optionally copying a source board.",
    parameters: CreateBoardWithWorkspaceSchema,
  })
  @McpResponse(BoardCreateResponseDto)
  async createBoard(
    @Payload() args: z.infer<typeof CreateBoardWithWorkspaceSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardService.create({ ...args, userId: user.id });
  }

  @Tool({
    name: "list_archived_cards",
    description: "List a board's archived cards, most recently archived first.",
    parameters: ArchivedCardsWithBoardSchema,
  })
  @McpResponse(ArchivedCardsDto)
  async listArchivedCards(
    @Payload() args: z.infer<typeof ArchivedCardsWithBoardSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardService.archivedCards({ ...args, userId: user.id });
  }

  @Tool({
    name: "update_board",
    description:
      "Update a board's name, slug, visibility, favourite or archived state.",
    parameters: UpdateBoardWithIdSchema,
  })
  @McpResponse(BoardUpdateResponseDto)
  async updateBoard(
    @Payload() args: z.infer<typeof UpdateBoardWithIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardService.update({ ...args, userId: user.id });
  }

  @Tool({
    name: "delete_board",
    description: "Delete a board with its lists and cards.",
    parameters: BoardIdSchema,
  })
  @McpResponse(SuccessResponseDto)
  async deleteBoard(
    @Payload() args: z.infer<typeof BoardIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardService.delete({ ...args, userId: user.id });
  }

  @Tool({
    name: "move_board",
    description: "Move a board and its contents to another workspace.",
    parameters: MoveBoardWithIdSchema,
  })
  @McpResponse(SuccessResponseDto)
  async moveBoard(
    @Payload() args: z.infer<typeof MoveBoardWithIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardService.move({ ...args, userId: user.id });
  }
}
