import { UseFilters } from "@nestjs/common";
import { Ctx, Payload } from "@nestjs/microservices";
import {
  McpController,
  McpExceptionFilter,
  McpRawRequest,
  Tool,
} from "@rekog/mcp-nest";
import { z } from "zod";

import { CardService } from "../../card/card.service.js";
import {
  ActivitiesQuerySchema,
  ActivitiesResponseDto,
  CardDetailDto,
  CardUpdateResponseDto,
  CommentDetailResponseDto,
  CommentResponseDto,
  CommentSchema,
  CreateCardSchema,
  DuplicateCardSchema,
  PublicIdResponseDto,
  SuccessResponseDto,
  UnarchiveCardResponseDto,
  UpdateCardSchema,
} from "../../card/dto/card.dto.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import {
  cardPublicId,
  commentPublicId,
  labelPublicId,
  workspaceMemberPublicId,
} from "./public-ids.js";

const CardIdSchema = z.object({ cardPublicId });
const CreateCardWithDefaultsSchema = CreateCardSchema.extend({
  description: CreateCardSchema.shape.description.default(""),
  labelPublicIds: CreateCardSchema.shape.labelPublicIds.default([]),
  memberPublicIds: CreateCardSchema.shape.memberPublicIds.default([]),
  position: CreateCardSchema.shape.position.default("end"),
});
const UpdateCardWithIdSchema = UpdateCardSchema.extend(CardIdSchema.shape);
const DuplicateCardWithIdSchema = DuplicateCardSchema.extend(
  CardIdSchema.shape,
);
const ActivitiesWithIdSchema = ActivitiesQuerySchema.extend(CardIdSchema.shape);
const AddCommentSchema = CommentSchema.extend(CardIdSchema.shape);
const CommentIdSchema = CardIdSchema.extend({
  commentPublicId,
});
const UpdateCommentSchema = CommentIdSchema.extend(CommentSchema.shape);
const CardLabelSchema = CardIdSchema.extend({
  labelPublicId,
});
const CardMemberSchema = CardIdSchema.extend({
  workspaceMemberPublicId,
});

type McpRequest = { user?: unknown } | undefined;

@UseFilters(McpExceptionFilter)
@McpController()
export class CardTools {
  constructor(private readonly cardService: CardService) {}

  @Tool({
    name: "get_card",
    description:
      "Get a card with its labels, members, checklists and attachments. Use get_card_activities for its comments and history.",
    parameters: CardIdSchema,
  })
  @McpResponse(CardDetailDto)
  async getCard(
    @Payload() args: z.infer<typeof CardIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.byId({ ...args, userId: user.id });
  }

  @Tool({
    name: "get_card_activities",
    description: "Get a card's activity history, paginated.",
    parameters: ActivitiesWithIdSchema,
  })
  @McpResponse(ActivitiesResponseDto)
  async getCardActivities(
    @Payload() args: z.infer<typeof ActivitiesWithIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.getActivities({ ...args, userId: user.id });
  }

  @Tool({
    name: "create_card",
    description:
      "Create a card in a list, optionally with labels, members, a due date (ISO 8601) and a priority (urgent, high, medium or low).",
    parameters: CreateCardWithDefaultsSchema,
  })
  @McpResponse(PublicIdResponseDto)
  async createCard(
    @Payload() args: z.infer<typeof CreateCardWithDefaultsSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.create({
      ...args,
      userId: user.id,
      userName: user.name,
    });
  }

  @Tool({
    name: "update_card",
    description:
      "Update a card's title, description, due date or priority (null clears it), or move it (listPublicId, plus index, afterCardPublicId or beforeCardPublicId).",
    parameters: UpdateCardWithIdSchema,
  })
  @McpResponse(CardUpdateResponseDto)
  async updateCard(
    @Payload() args: z.infer<typeof UpdateCardWithIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.update({
      ...args,
      userId: user.id,
      userName: user.name,
    });
  }

  @Tool({
    name: "delete_card",
    description:
      "Delete a card. This can't be undone; use archive_card to keep it.",
    parameters: CardIdSchema,
  })
  @McpResponse(SuccessResponseDto)
  async deleteCard(
    @Payload() args: z.infer<typeof CardIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.delete({
      ...args,
      userId: user.id,
      userName: user.name,
    });
  }

  @Tool({
    name: "archive_card",
    description:
      "Archive a card: takes it off the board but keeps it, so it can be unarchived.",
    parameters: CardIdSchema,
  })
  @McpResponse(SuccessResponseDto)
  async archiveCard(
    @Payload() args: z.infer<typeof CardIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.archive({
      ...args,
      userId: user.id,
      userName: user.name,
    });
  }

  @Tool({
    name: "unarchive_card",
    description:
      "Unarchive a card: puts it at the end of its list, or the board's first list if that list was deleted.",
    parameters: CardIdSchema,
  })
  @McpResponse(UnarchiveCardResponseDto)
  async unarchiveCard(
    @Payload() args: z.infer<typeof CardIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.unarchive({
      ...args,
      userId: user.id,
      userName: user.name,
    });
  }

  @Tool({
    name: "duplicate_card",
    description:
      "Duplicate a card into a list, optionally copying labels, members and checklists.",
    parameters: DuplicateCardWithIdSchema,
  })
  @McpResponse(PublicIdResponseDto)
  async duplicateCard(
    @Payload() args: z.infer<typeof DuplicateCardWithIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.duplicate({ ...args, userId: user.id });
  }

  @Tool({
    name: "add_card_label",
    description:
      "Add a label to a card. Does nothing if the card already has it.",
    parameters: CardLabelSchema,
  })
  @McpResponse(SuccessResponseDto)
  async addCardLabel(
    @Payload() args: z.infer<typeof CardLabelSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.addLabel({ ...args, userId: user.id });
  }

  @Tool({
    name: "remove_card_label",
    description:
      "Remove a label from a card. Does nothing if the card doesn't have it.",
    parameters: CardLabelSchema,
  })
  @McpResponse(SuccessResponseDto)
  async removeCardLabel(
    @Payload() args: z.infer<typeof CardLabelSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.removeLabel({ ...args, userId: user.id });
  }

  @Tool({
    name: "add_card_member",
    description:
      "Assign a workspace member to a card. Does nothing if they're already assigned.",
    parameters: CardMemberSchema,
  })
  @McpResponse(SuccessResponseDto)
  async addCardMember(
    @Payload() args: z.infer<typeof CardMemberSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.addMember({ ...args, userId: user.id });
  }

  @Tool({
    name: "remove_card_member",
    description:
      "Unassign a workspace member from a card. Does nothing if they aren't assigned.",
    parameters: CardMemberSchema,
  })
  @McpResponse(SuccessResponseDto)
  async removeCardMember(
    @Payload() args: z.infer<typeof CardMemberSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.removeMember({ ...args, userId: user.id });
  }

  @Tool({
    name: "get_card_comment",
    description:
      "Get a comment on a card, with its author's user ID and when it was created and last edited.",
    parameters: CommentIdSchema,
  })
  @McpResponse(CommentDetailResponseDto)
  async getCardComment(
    @Payload() args: z.infer<typeof CommentIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.getComment({ ...args, userId: user.id });
  }

  @Tool({
    name: "add_card_comment",
    description: "Add a comment to a card.",
    parameters: AddCommentSchema,
  })
  @McpResponse(CommentResponseDto)
  async addCardComment(
    @Payload() args: z.infer<typeof AddCommentSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.addComment({ ...args, userId: user.id });
  }

  @Tool({
    name: "update_card_comment",
    description: "Edit a comment on a card.",
    parameters: UpdateCommentSchema,
  })
  @McpResponse(CommentResponseDto)
  async updateCardComment(
    @Payload() args: z.infer<typeof UpdateCommentSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.updateComment({ ...args, userId: user.id });
  }

  @Tool({
    name: "delete_card_comment",
    description: "Delete a comment from a card.",
    parameters: CommentIdSchema,
  })
  @McpResponse(PublicIdResponseDto)
  async deleteCardComment(
    @Payload() args: z.infer<typeof CommentIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.cardService.deleteComment({ ...args, userId: user.id });
  }
}
