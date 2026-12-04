import { Body, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { NoContent } from "../../common/decorators/no-content.decorator.js";
import {
  CreateListDto,
  ListDetailResponseDto,
  UpdateListDto,
} from "./dto/list.dto.js";
import { ListService } from "./list.service.js";

@AuthenticatedController("Lists", "lists")
export class ListController {
  constructor(private readonly listService: ListService) {}

  @Post()
  @ApiOperation({ operationId: "createList", summary: "Create a list" })
  @ZodResponse({ status: 201, type: ListDetailResponseDto })
  async create(
    @CurrentUser() user: User,
    @Body() input: CreateListDto,
  ): Promise<ListDetailResponseDto> {
    return this.listService.create({
      name: input.name,
      boardPublicId: input.boardPublicId,
      userId: user.id,
    });
  }

  @Get(":listPublicId")
  @ApiOperation({ operationId: "getList", summary: "Get a list" })
  @ApiParam({ name: "listPublicId" })
  @ZodResponse({ status: 200, type: ListDetailResponseDto })
  async get(
    @CurrentUser() user: User,
    @Param("listPublicId") listPublicId: string,
  ): Promise<ListDetailResponseDto> {
    return this.listService.get({ listPublicId, userId: user.id });
  }

  @Delete(":listPublicId")
  @ApiOperation({ operationId: "deleteList", summary: "Delete a list" })
  @ApiParam({ name: "listPublicId" })
  @NoContent()
  async delete(
    @CurrentUser() user: User,
    @Param("listPublicId") listPublicId: string,
  ): Promise<void> {
    await this.listService.delete({ listPublicId, userId: user.id });
  }

  @Patch(":listPublicId")
  @ApiOperation({ operationId: "updateList", summary: "Update a list" })
  @ApiParam({ name: "listPublicId" })
  @ZodResponse({ status: 200, type: ListDetailResponseDto })
  async update(
    @CurrentUser() user: User,
    @Param("listPublicId") listPublicId: string,
    @Body() input: UpdateListDto,
  ): Promise<ListDetailResponseDto> {
    return this.listService.update({ ...input, listPublicId, userId: user.id });
  }
}
