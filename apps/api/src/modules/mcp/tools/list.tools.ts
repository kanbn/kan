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
  CreateListSchema,
  DeleteListResponseDto,
  ListDetailResponseDto,
  ListResponseDto,
  UpdateListSchema,
} from "../../list/dto/list.dto.js";
import { ListService } from "../../list/list.service.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { listPublicId } from "./public-ids.js";

const ListIdSchema = z.object({
  listPublicId,
});

const UpdateListWithIdSchema = UpdateListSchema.extend({
  listPublicId,
});

@UseFilters(McpExceptionFilter)
@McpController()
export class ListTools {
  constructor(private readonly listService: ListService) {}

  @Tool({
    name: "get_list",
    description: "Get a list's name and its board's public ID.",
    parameters: ListIdSchema,
  })
  @McpResponse(ListDetailResponseDto)
  async getList(
    @Payload() args: z.infer<typeof ListIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.listService.get({ ...args, userId: user.id });
  }

  @Tool({
    name: "create_list",
    description: "Create a list on a board, on behalf of the current user.",
    parameters: CreateListSchema,
  })
  @McpResponse(ListResponseDto)
  async createList(
    @Payload() args: z.infer<typeof CreateListSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.listService.create({
      name: args.name,
      boardPublicId: args.boardPublicId,
      userId: user.id,
    });
  }

  @Tool({
    name: "delete_list",
    description: "Delete a list, on behalf of the current user.",
    parameters: ListIdSchema,
  })
  @McpResponse(DeleteListResponseDto)
  async deleteList(
    @Payload() args: z.infer<typeof ListIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.listService.delete({
      listPublicId: args.listPublicId,
      userId: user.id,
    });
  }

  @Tool({
    name: "update_list",
    description:
      "Update a list's name, or move it (index, afterListPublicId or beforeListPublicId), on behalf of the current user.",
    parameters: UpdateListWithIdSchema,
  })
  @McpResponse(ListResponseDto)
  async updateList(
    @Payload() args: z.infer<typeof UpdateListWithIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.listService.update({ ...args, userId: user.id });
  }
}
