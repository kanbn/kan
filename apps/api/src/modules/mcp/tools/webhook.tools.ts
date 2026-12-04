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
  CreateWebhookSchema,
  DeleteWebhookResponseDto,
  TestWebhookResponseDto,
  UpdateWebhookSchema,
  WebhookListResponseDto,
  WebhookResponseDto,
} from "../../webhook/dto/webhook.dto.js";
import { WebhookService } from "../../webhook/webhook.service.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { webhookPublicId, workspacePublicId } from "./public-ids.js";

const WorkspaceIdSchema = z.object({
  workspacePublicId,
});

const WebhookIdSchema = WorkspaceIdSchema.extend({
  webhookPublicId,
});

const CreateWebhookWithWorkspaceSchema = CreateWebhookSchema.extend(
  WorkspaceIdSchema.shape,
);

const UpdateWebhookWithIdSchema = UpdateWebhookSchema.extend(
  WebhookIdSchema.shape,
);

type McpRequest = { user?: unknown } | undefined;

@UseFilters(McpExceptionFilter)
@McpController()
export class WebhookTools {
  constructor(private readonly webhookService: WebhookService) {}

  @Tool({
    name: "list_webhooks",
    description:
      "List a workspace's webhooks. Requires workspace manage permission.",
    parameters: WorkspaceIdSchema,
  })
  @McpResponse(WebhookListResponseDto)
  async listWebhooks(
    @Payload() args: z.infer<typeof WorkspaceIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return {
      results: await this.webhookService.list({ ...args, userId: user.id }),
    };
  }

  @Tool({
    name: "get_webhook",
    description:
      "Get one of a workspace's webhooks. Requires workspace manage permission.",
    parameters: WebhookIdSchema,
  })
  @McpResponse(WebhookResponseDto)
  async getWebhook(
    @Payload() args: z.infer<typeof WebhookIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.webhookService.get({ ...args, userId: user.id });
  }

  @Tool({
    name: "create_webhook",
    description: "Create a webhook for a workspace (HTTPS, public hosts only).",
    parameters: CreateWebhookWithWorkspaceSchema,
  })
  @McpResponse(WebhookResponseDto)
  async createWebhook(
    @Payload() args: z.infer<typeof CreateWebhookWithWorkspaceSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.webhookService.create({ ...args, userId: user.id });
  }

  @Tool({
    name: "update_webhook",
    description: "Update a workspace webhook.",
    parameters: UpdateWebhookWithIdSchema,
  })
  @McpResponse(WebhookResponseDto)
  async updateWebhook(
    @Payload() args: z.infer<typeof UpdateWebhookWithIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.webhookService.update({ ...args, userId: user.id });
  }

  @Tool({
    name: "delete_webhook",
    description: "Delete a workspace webhook.",
    parameters: WebhookIdSchema,
  })
  @McpResponse(DeleteWebhookResponseDto)
  async deleteWebhook(
    @Payload() args: z.infer<typeof WebhookIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.webhookService.delete({ ...args, userId: user.id });
  }

  @Tool({
    name: "test_webhook",
    description: "Send a test payload to a workspace webhook.",
    parameters: WebhookIdSchema,
  })
  @McpResponse(TestWebhookResponseDto)
  async testWebhook(
    @Payload() args: z.infer<typeof WebhookIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.webhookService.test({
      ...args,
      userId: user.id,
      userName: user.name,
    });
  }
}
