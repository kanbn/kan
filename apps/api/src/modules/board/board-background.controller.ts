import type { Request } from "express";
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiParam, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { OptionalAuthGuard } from "../../common/guards/optional-auth.guard.js";
import {
  ApiRawUpload,
  readUploadHeaders,
} from "../../common/raw-upload.util.js";
import { BoardBackgroundService } from "./board-background.service.js";
import {
  BoardBackgroundUrlsDto,
  BoardBackgroundUrlsQueryDto,
  SetBoardBackgroundDto,
} from "./dto/board-background.dto.js";
import { SuccessResponseDto } from "./dto/board.dto.js";

@AuthenticatedController("Boards", "boards/:boardPublicId/background")
@ApiParam({ name: "boardPublicId" })
export class BoardBackgroundController {
  constructor(private readonly backgrounds: BoardBackgroundService) {}

  @Put()
  @ApiOperation({
    operationId: "setBoardBackground",
    summary: "Set or clear a board background colour",
  })
  @ZodResponse({ status: 200, type: SuccessResponseDto })
  async set(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Body() input: SetBoardBackgroundDto,
  ) {
    return this.backgrounds.set({ boardPublicId, ...input, userId: user.id });
  }

  @Post("image")
  @ApiOperation({
    operationId: "uploadBoardBackground",
    summary: "Upload a board background image",
  })
  @ApiRawUpload()
  @ZodResponse({ status: 201, type: SuccessResponseDto })
  async upload(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Req() req: Request,
  ) {
    return this.backgrounds.upload({
      boardPublicId,
      userId: user.id,
      ...readUploadHeaders(req, 50 * 1024 * 1024),
      body: req,
    });
  }
}

@ApiTags("Boards")
@Controller("board-backgrounds/urls")
@UseGuards(OptionalAuthGuard)
export class BoardBackgroundReadController {
  constructor(private readonly backgrounds: BoardBackgroundService) {}

  @Get()
  @ApiOperation({
    operationId: "getBoardBackgroundUrls",
    summary: "Get board background preview URLs",
  })
  @ZodResponse({ status: 200, type: BoardBackgroundUrlsDto })
  async urls(
    @CurrentUser() user: User | undefined,
    @Query() input: BoardBackgroundUrlsQueryDto,
  ) {
    return this.backgrounds.urls({ ...input, userId: user?.id });
  }
}
