import { Body, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { NoContent } from "../../common/decorators/no-content.decorator.js";
import { ChecklistService } from "./checklist.service.js";
import {
  ChecklistDetailResponseDto,
  ChecklistItemResponseDto,
  CreateChecklistDto,
  CreateChecklistItemDto,
  UpdateChecklistDto,
  UpdateChecklistItemDto,
} from "./dto/checklist.dto.js";

@AuthenticatedController("Cards", "cards")
export class CardChecklistController {
  constructor(private readonly checklistService: ChecklistService) {}

  @Post(":cardPublicId/checklists")
  @ApiOperation({
    operationId: "createChecklist",
    summary: "Add a checklist to a card",
  })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 201, type: ChecklistDetailResponseDto })
  async create(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Body() input: CreateChecklistDto,
  ): Promise<ChecklistDetailResponseDto> {
    return this.checklistService.create({
      cardPublicId,
      name: input.name,
      userId: user.id,
    });
  }
}

@AuthenticatedController("Cards", "checklists")
export class ChecklistController {
  constructor(private readonly checklistService: ChecklistService) {}

  @Get(":checklistPublicId")
  @ApiOperation({
    operationId: "getChecklist",
    summary: "Get a checklist with its items",
  })
  @ApiParam({ name: "checklistPublicId" })
  @ZodResponse({ status: 200, type: ChecklistDetailResponseDto })
  async get(
    @CurrentUser() user: User,
    @Param("checklistPublicId") checklistPublicId: string,
  ): Promise<ChecklistDetailResponseDto> {
    return this.checklistService.get({ checklistPublicId, userId: user.id });
  }

  @Patch(":checklistPublicId")
  @ApiOperation({
    operationId: "updateChecklist",
    summary: "Update a checklist",
  })
  @ApiParam({ name: "checklistPublicId" })
  @ZodResponse({ status: 200, type: ChecklistDetailResponseDto })
  async update(
    @CurrentUser() user: User,
    @Param("checklistPublicId") checklistPublicId: string,
    @Body() input: UpdateChecklistDto,
  ): Promise<ChecklistDetailResponseDto> {
    return this.checklistService.update({
      checklistPublicId,
      name: input.name,
      userId: user.id,
    });
  }

  @Delete(":checklistPublicId")
  @ApiOperation({
    operationId: "deleteChecklist",
    summary: "Delete a checklist",
  })
  @ApiParam({ name: "checklistPublicId" })
  @NoContent()
  async delete(
    @CurrentUser() user: User,
    @Param("checklistPublicId") checklistPublicId: string,
  ): Promise<void> {
    await this.checklistService.delete({
      checklistPublicId,
      userId: user.id,
    });
  }

  @Post(":checklistPublicId/items")
  @ApiOperation({
    operationId: "createChecklistItem",
    summary: "Add an item to a checklist",
  })
  @ApiParam({ name: "checklistPublicId" })
  @ZodResponse({ status: 201, type: ChecklistItemResponseDto })
  async createItem(
    @CurrentUser() user: User,
    @Param("checklistPublicId") checklistPublicId: string,
    @Body() input: CreateChecklistItemDto,
  ): Promise<ChecklistItemResponseDto> {
    return this.checklistService.createItem({
      checklistPublicId,
      title: input.title,
      userId: user.id,
    });
  }
}

@AuthenticatedController("Cards", "checklist-items")
export class ChecklistItemController {
  constructor(private readonly checklistService: ChecklistService) {}

  @Patch(":checklistItemPublicId")
  @ApiOperation({
    operationId: "updateChecklistItem",
    summary: "Update a checklist item",
  })
  @ApiParam({ name: "checklistItemPublicId" })
  @ZodResponse({ status: 200, type: ChecklistItemResponseDto })
  async updateItem(
    @CurrentUser() user: User,
    @Param("checklistItemPublicId") checklistItemPublicId: string,
    @Body() input: UpdateChecklistItemDto,
  ): Promise<ChecklistItemResponseDto> {
    return this.checklistService.updateItem({
      ...input,
      checklistItemPublicId,
      userId: user.id,
    });
  }

  @Delete(":checklistItemPublicId")
  @ApiOperation({
    operationId: "deleteChecklistItem",
    summary: "Delete a checklist item",
  })
  @ApiParam({ name: "checklistItemPublicId" })
  @NoContent()
  async deleteItem(
    @CurrentUser() user: User,
    @Param("checklistItemPublicId") checklistItemPublicId: string,
  ): Promise<void> {
    await this.checklistService.deleteItem({
      checklistItemPublicId,
      userId: user.id,
    });
  }
}
