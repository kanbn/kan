import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiParam, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { NoContent } from "../../common/decorators/no-content.decorator.js";
import { OptionalAuthGuard } from "../../common/guards/optional-auth.guard.js";
import { BoardService } from "./board.service.js";
import {
  ArchivedCardsDto,
  ArchivedCardsQueryDto,
  BoardBySlugDto,
  BoardBySlugQueryDto,
  BoardCoverUrlsDto,
  BoardCoverUrlsQueryDto,
  BoardDetailDto,
  BoardDetailQueryDto,
  BoardListQueryDto,
  BoardListResponseDto,
  BoardSlugAvailabilityDto,
  BoardSlugAvailabilityQueryDto,
  BoardSummaryDto,
  CreateBoardDto,
  MoveBoardDto,
  UpdateBoardDto,
} from "./dto/board.dto.js";

@AuthenticatedController("Boards", "workspaces/:workspacePublicId/boards")
@ApiParam({ name: "workspacePublicId" })
export class WorkspaceBoardController {
  constructor(private readonly boardService: BoardService) {}

  @Get()
  @ApiOperation({
    operationId: "getBoards",
    summary: "List a workspace's boards",
  })
  @ZodResponse({ status: 200, type: BoardListResponseDto })
  async all(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
    @Query() query: BoardListQueryDto,
  ) {
    const results = await this.boardService.all({
      workspacePublicId,
      type: query.type,
      archived: query.archived,
      userId: user.id,
    });
    return { results };
  }

  @Post()
  @ApiOperation({ operationId: "createBoard", summary: "Create a board" })
  @ZodResponse({ status: 201, type: BoardSummaryDto })
  async create(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
    @Body() input: CreateBoardDto,
  ) {
    return this.boardService.create({
      workspacePublicId,
      ...input,
      userId: user.id,
    });
  }
}

@AuthenticatedController("Boards", "boards")
export class BoardController {
  constructor(private readonly boardService: BoardService) {}

  @Get(":boardPublicId")
  @ApiOperation({
    operationId: "getBoard",
    summary: "Get a board by public ID",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: BoardDetailDto })
  async byId(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: BoardDetailQueryDto,
  ) {
    return this.boardService.byId({
      boardPublicId,
      ...query,
      userId: user.id,
    });
  }

  @Get(":boardPublicId/archived-cards")
  @ApiOperation({
    operationId: "getArchivedCards",
    summary: "List a board's archived cards",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: ArchivedCardsDto })
  async archivedCards(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: ArchivedCardsQueryDto,
  ) {
    return this.boardService.archivedCards({
      boardPublicId,
      ...query,
      userId: user.id,
    });
  }

  @Patch(":boardPublicId")
  @ApiOperation({ operationId: "updateBoard", summary: "Update a board" })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: BoardSummaryDto })
  async update(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Body() input: UpdateBoardDto,
  ) {
    return this.boardService.update({
      boardPublicId,
      ...input,
      userId: user.id,
    });
  }

  @Delete(":boardPublicId")
  @ApiOperation({ operationId: "deleteBoard", summary: "Delete a board" })
  @ApiParam({ name: "boardPublicId" })
  @NoContent()
  async delete(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
  ) {
    await this.boardService.delete({ boardPublicId, userId: user.id });
  }

  @Post(":boardPublicId/move")
  @ApiOperation({
    operationId: "moveBoard",
    summary: "Move a board to another workspace",
  })
  @ApiParam({ name: "boardPublicId" })
  @NoContent()
  async move(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Body() input: MoveBoardDto,
  ) {
    await this.boardService.move({
      boardPublicId,
      targetWorkspacePublicId: input.targetWorkspacePublicId,
      userId: user.id,
    });
  }

  @Get(":boardPublicId/check-slug-availability")
  @ApiOperation({
    operationId: "checkBoardSlugAvailability",
    summary: "Check if a board slug is available",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: BoardSlugAvailabilityDto })
  async checkSlugAvailability(
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: BoardSlugAvailabilityQueryDto,
  ) {
    return this.boardService.checkSlugAvailability({
      boardPublicId,
      boardSlug: query.boardSlug,
    });
  }
}

@ApiTags("Boards")
@Controller("boards/:boardPublicId/cover-urls")
@UseGuards(OptionalAuthGuard)
export class BoardCoverController {
  constructor(private readonly boardService: BoardService) {}

  @Get()
  @ApiOperation({
    operationId: "getBoardCoverUrls",
    summary: "Get cover previews for a board",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: BoardCoverUrlsDto })
  async coverUrls(
    @CurrentUser() user: User | undefined,
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: BoardCoverUrlsQueryDto,
  ): Promise<BoardCoverUrlsDto> {
    return this.boardService.coverUrls({
      boardPublicId,
      ...query,
      userId: user?.id,
    });
  }
}

// Public: anonymous visitors can view boards whose visibility is "public".
@ApiTags("Boards")
@Controller("workspaces/:workspaceSlug/boards/:boardSlug")
export class PublicBoardController {
  constructor(private readonly boardService: BoardService) {}

  @Get()
  @ApiOperation({
    operationId: "getPublicBoardBySlug",
    summary: "Get a public board by workspace and board slug",
  })
  @ApiParam({ name: "workspaceSlug" })
  @ApiParam({ name: "boardSlug" })
  @ZodResponse({ status: 200, type: BoardBySlugDto })
  async bySlug(
    @Param("workspaceSlug") workspaceSlug: string,
    @Param("boardSlug") boardSlug: string,
    @Query() query: BoardBySlugQueryDto,
  ) {
    return this.boardService.bySlug({ workspaceSlug, boardSlug, ...query });
  }
}
