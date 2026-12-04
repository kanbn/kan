import { UseFilters } from "@nestjs/common";
import { Ctx, Payload } from "@nestjs/microservices";
import {
  McpController,
  McpExceptionFilter,
  McpRawRequest,
  Tool,
} from "@rekog/mcp-nest";
import { z } from "zod";

import {
  CreateLabelSchema,
  DeleteLabelResponseDto,
  LabelResponseDto,
  UpdateLabelSchema,
} from "../../label/dto/label.dto.js";
import { LabelService } from "../../label/label.service.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { labelPublicId } from "./public-ids.js";

const GetLabelSchema = z.object({
  labelPublicId,
});

const DeleteLabelSchema = z.object({
  labelPublicId,
});

const UpdateLabelWithIdSchema = UpdateLabelSchema.extend({
  labelPublicId,
});

@UseFilters(McpExceptionFilter)
@McpController()
export class LabelTools {
  constructor(private readonly labelService: LabelService) {}

  @Tool({
    name: "get_label",
    description: "Get a label by public ID, on behalf of the current user.",
    parameters: GetLabelSchema,
  })
  @McpResponse(LabelResponseDto)
  async getLabel(
    @Payload() args: z.infer<typeof GetLabelSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.labelService.byPublicId({
      labelPublicId: args.labelPublicId,
      userId: user.id,
    });
  }

  @Tool({
    name: "create_label",
    description: "Create a label on a board, on behalf of the current user.",
    parameters: CreateLabelSchema,
  })
  @McpResponse(LabelResponseDto)
  async createLabel(
    @Payload() args: z.infer<typeof CreateLabelSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.labelService.create({
      name: args.name,
      boardPublicId: args.boardPublicId,
      colourCode: args.colourCode,
      userId: user.id,
    });
  }

  @Tool({
    name: "update_label",
    description:
      "Update a label's name or colour, on behalf of the current user.",
    parameters: UpdateLabelWithIdSchema,
  })
  @McpResponse(LabelResponseDto)
  async updateLabel(
    @Payload() args: z.infer<typeof UpdateLabelWithIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.labelService.update({
      labelPublicId: args.labelPublicId,
      name: args.name,
      colourCode: args.colourCode,
      userId: user.id,
    });
  }

  @Tool({
    name: "delete_label",
    description: "Delete a label, on behalf of the current user.",
    parameters: DeleteLabelSchema,
  })
  @McpResponse(DeleteLabelResponseDto)
  async deleteLabel(
    @Payload() args: z.infer<typeof DeleteLabelSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.labelService.delete({
      labelPublicId: args.labelPublicId,
      userId: user.id,
    });
  }
}
