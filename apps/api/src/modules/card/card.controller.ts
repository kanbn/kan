import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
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
import { CardService } from "./card.service.js";
import { CardCoverDto, SetCardCoverDto } from "./dto/card-cover.dto.js";
import {
  ActivitiesQueryDto,
  ActivitiesResponseDto,
  CardDetailDto,
  CommentDetailResponseDto,
  CommentDto,
  CreateCardDto,
  DuplicateCardDto,
  UpdateCardDto,
} from "./dto/card.dto.js";

@AuthenticatedController("Cards", "cards")
export class CardController {
  constructor(private readonly cardService: CardService) {}

  @Post()
  @ApiOperation({ operationId: "createCard", summary: "Create a card" })
  @ZodResponse({ status: 201, type: CardDetailDto })
  async create(@CurrentUser() user: User, @Body() input: CreateCardDto) {
    return this.cardService.create({
      ...input,
      userId: user.id,
      userName: user.name,
    });
  }

  @Patch(":cardPublicId")
  @ApiOperation({ operationId: "updateCard", summary: "Update a card" })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 200, type: CardDetailDto })
  async update(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Body() input: UpdateCardDto,
  ) {
    return this.cardService.update({
      cardPublicId,
      ...input,
      userId: user.id,
      userName: user.name,
    });
  }

  @Put(":cardPublicId/cover")
  @ApiOperation({
    operationId: "setCardCover",
    summary: "Set or remove a card cover",
  })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 200, type: CardCoverDto })
  async setCover(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Body() input: SetCardCoverDto,
  ) {
    return this.cardService.setCover({
      cardPublicId,
      ...input,
      userId: user.id,
      userName: user.name,
    });
  }

  @Delete(":cardPublicId")
  @ApiOperation({ operationId: "deleteCard", summary: "Delete a card" })
  @ApiParam({ name: "cardPublicId" })
  @NoContent()
  async delete(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
  ) {
    await this.cardService.delete({
      cardPublicId,
      userId: user.id,
      userName: user.name,
    });
  }

  @Post(":cardPublicId/archive")
  @ApiOperation({ operationId: "archiveCard", summary: "Archive a card" })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 200, type: CardDetailDto })
  async archive(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
  ) {
    return this.cardService.archive({
      cardPublicId,
      userId: user.id,
      userName: user.name,
    });
  }

  @Post(":cardPublicId/unarchive")
  @ApiOperation({ operationId: "unarchiveCard", summary: "Unarchive a card" })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 200, type: CardDetailDto })
  async unarchive(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
  ) {
    return this.cardService.unarchive({
      cardPublicId,
      userId: user.id,
      userName: user.name,
    });
  }

  @Post(":cardPublicId/duplicate")
  @ApiOperation({ operationId: "duplicateCard", summary: "Duplicate a card" })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 201, type: CardDetailDto })
  async duplicate(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Body() input: DuplicateCardDto,
  ) {
    return this.cardService.duplicate({
      cardPublicId,
      ...input,
      userId: user.id,
    });
  }

  @Post(":cardPublicId/comments")
  @ApiOperation({ operationId: "addCardComment", summary: "Add a comment" })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 201, type: CommentDetailResponseDto })
  async addComment(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Body() input: CommentDto,
  ) {
    return this.cardService.addComment({
      cardPublicId,
      comment: input.comment,
      userId: user.id,
    });
  }

  @Get(":cardPublicId/comments/:commentPublicId")
  @ApiOperation({ operationId: "getCardComment", summary: "Get a comment" })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "commentPublicId" })
  @ZodResponse({ status: 200, type: CommentDetailResponseDto })
  async getComment(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("commentPublicId") commentPublicId: string,
  ) {
    return this.cardService.getComment({
      cardPublicId,
      commentPublicId,
      userId: user.id,
    });
  }

  @Patch(":cardPublicId/comments/:commentPublicId")
  @ApiOperation({
    operationId: "updateCardComment",
    summary: "Update a comment",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "commentPublicId" })
  @ZodResponse({ status: 200, type: CommentDetailResponseDto })
  async updateComment(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("commentPublicId") commentPublicId: string,
    @Body() input: CommentDto,
  ) {
    return this.cardService.updateComment({
      cardPublicId,
      commentPublicId,
      comment: input.comment,
      userId: user.id,
    });
  }

  @Delete(":cardPublicId/comments/:commentPublicId")
  @ApiOperation({
    operationId: "deleteCardComment",
    summary: "Delete a comment",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "commentPublicId" })
  @NoContent()
  async deleteComment(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("commentPublicId") commentPublicId: string,
  ) {
    await this.cardService.deleteComment({
      cardPublicId,
      commentPublicId,
      userId: user.id,
    });
  }

  @Put(":cardPublicId/labels/:labelPublicId")
  @ApiOperation({
    operationId: "addCardLabel",
    summary: "Add a label to a card",
    description: "Does nothing if the card already has the label.",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "labelPublicId" })
  @NoContent()
  async addLabel(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("labelPublicId") labelPublicId: string,
  ) {
    await this.cardService.addLabel({
      cardPublicId,
      labelPublicId,
      userId: user.id,
    });
  }

  @Delete(":cardPublicId/labels/:labelPublicId")
  @ApiOperation({
    operationId: "removeCardLabel",
    summary: "Remove a label from a card",
    description: "Does nothing if the card doesn't have the label.",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "labelPublicId" })
  @NoContent()
  async removeLabel(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("labelPublicId") labelPublicId: string,
  ) {
    await this.cardService.removeLabel({
      cardPublicId,
      labelPublicId,
      userId: user.id,
    });
  }

  @Put(":cardPublicId/members/:workspaceMemberPublicId")
  @ApiOperation({
    operationId: "addCardMember",
    summary: "Add a member to a card",
    description: "Does nothing if the member is already on the card.",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "workspaceMemberPublicId" })
  @NoContent()
  async addMember(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("workspaceMemberPublicId") workspaceMemberPublicId: string,
  ) {
    await this.cardService.addMember({
      cardPublicId,
      workspaceMemberPublicId,
      userId: user.id,
    });
  }

  @Delete(":cardPublicId/members/:workspaceMemberPublicId")
  @ApiOperation({
    operationId: "removeCardMember",
    summary: "Remove a member from a card",
    description: "Does nothing if the member isn't on the card.",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "workspaceMemberPublicId" })
  @NoContent()
  async removeMember(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("workspaceMemberPublicId") workspaceMemberPublicId: string,
  ) {
    await this.cardService.removeMember({
      cardPublicId,
      workspaceMemberPublicId,
      userId: user.id,
    });
  }
}

// Cards on public boards are readable anonymously; for private boards the
// service requires a user with card:view and board access.
@ApiTags("Cards")
@UseGuards(OptionalAuthGuard)
@Controller("cards")
export class CardReadController {
  constructor(private readonly cardService: CardService) {}

  @Get(":cardPublicId")
  @ApiOperation({ operationId: "getCard", summary: "Get a card by public ID" })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 200, type: CardDetailDto })
  async byId(
    @CurrentUser() user: User | undefined,
    @Param("cardPublicId") cardPublicId: string,
  ) {
    return this.cardService.byId({ cardPublicId, userId: user?.id });
  }

  @Get(":cardPublicId/activities")
  @ApiOperation({
    operationId: "getCardActivities",
    summary: "Get a card's activities, paginated",
  })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 200, type: ActivitiesResponseDto })
  async getActivities(
    @CurrentUser() user: User | undefined,
    @Param("cardPublicId") cardPublicId: string,
    @Query() query: ActivitiesQueryDto,
  ) {
    return this.cardService.getActivities({
      cardPublicId,
      ...query,
      userId: user?.id,
    });
  }
}
