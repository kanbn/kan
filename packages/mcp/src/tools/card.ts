import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import type { KanClient } from "../client.js";

const priorityDescription = "Priority: urgent, high, medium or low";

export function registerCardTools(server: McpServer, client: KanClient): void {
  server.registerTool(
    "create_card",
    {
      description: "Create a new card in a list",
      inputSchema: z.object({
        listPublicId: z.string().describe("The list's public ID"),
        title: z.string().describe("Card title"),
        description: z
          .string()
          .optional()
          .describe("Card description (markdown supported)"),
        dueDate: z.string().optional().describe("Due date in ISO 8601 format"),
        priority: z
          .enum(["urgent", "high", "medium", "low"])
          .optional()
          .describe(`${priorityDescription} (default: none)`),
        labelPublicIds: z
          .array(z.string())
          .optional()
          .describe("Public IDs of labels to attach"),
        memberPublicIds: z
          .array(z.string())
          .optional()
          .describe("Public IDs of workspace members to assign"),
        position: z
          .enum(["start", "end"])
          .optional()
          .describe("Where to insert the card in the list (default: end)"),
      }),
    },
    async ({
      listPublicId,
      title,
      description,
      dueDate,
      priority,
      labelPublicIds,
      memberPublicIds,
      position,
    }) => {
      const data = await client.request("POST", "/cards", {
        listPublicId,
        title,
        description: description ?? "",
        dueDate,
        priority,
        labelPublicIds: labelPublicIds ?? [],
        memberPublicIds: memberPublicIds ?? [],
        position: position ?? "end",
      });
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "get_card",
    {
      description:
        "Get a card with its labels, members, checklists and attachments. Use get_card_activities for its comments and history.",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID"),
      }),
    },
    async ({ cardPublicId }) => {
      const data = await client.request("GET", `/cards/${cardPublicId}`);
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "update_card",
    {
      description:
        "Update a card's title, description, due date or priority, or move it (listPublicId, plus index, afterCardPublicId or beforeCardPublicId)",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID"),
        title: z.string().optional().describe("New card title"),
        description: z.string().optional().describe("New description"),
        dueDate: z
          .string()
          .nullable()
          .optional()
          .describe("Due date in ISO 8601, or null to clear"),
        priority: z
          .enum(["urgent", "high", "medium", "low"])
          .nullable()
          .optional()
          .describe(`${priorityDescription}, or null to clear`),
        listPublicId: z
          .string()
          .optional()
          .describe("Move card to this list (public ID)"),
        index: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe(
            "Zero-based position in the card's list, or in listPublicId when moving; 0 is the top",
          ),
        afterCardPublicId: z
          .string()
          .optional()
          .describe(
            "Put the card straight after this card. Use instead of index",
          ),
        beforeCardPublicId: z
          .string()
          .optional()
          .describe(
            "Put the card straight before this card. Use instead of index",
          ),
      }),
    },
    async ({ cardPublicId, ...changes }) => {
      const data = await client.request(
        "PATCH",
        `/cards/${cardPublicId}`,
        changes,
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "delete_card",
    {
      description: "Delete a card (soft delete)",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID"),
      }),
    },
    async ({ cardPublicId }) => {
      const data = await client.request("DELETE", `/cards/${cardPublicId}`);
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "duplicate_card",
    {
      description: "Duplicate a card to the same or a different list",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID to duplicate"),
        targetListPublicId: z
          .string()
          .optional()
          .describe("Target list public ID (defaults to same list)"),
        copyLabels: z
          .boolean()
          .optional()
          .default(true)
          .describe("Copy labels to the duplicate"),
        copyMembers: z
          .boolean()
          .optional()
          .default(true)
          .describe("Copy assigned members to the duplicate"),
        copyChecklists: z
          .boolean()
          .optional()
          .default(true)
          .describe("Copy checklists to the duplicate"),
      }),
    },
    async ({
      cardPublicId,
      targetListPublicId,
      copyLabels = true,
      copyMembers = true,
      copyChecklists = true,
    }) => {
      let listPublicId = targetListPublicId;
      if (!listPublicId) {
        const card = await client.request<{ list: { publicId: string } }>(
          "GET",
          `/cards/${cardPublicId}`,
        );
        listPublicId = card.list.publicId;
      }

      const data = await client.request(
        "POST",
        `/cards/${cardPublicId}/duplicate`,
        {
          listPublicId,
          copyLabels,
          copyMembers,
          copyChecklists,
        },
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "get_card_activities",
    {
      description: "Get the activity history of a card",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID"),
        cursor: z
          .string()
          .optional()
          .describe(
            "nextCursor from the previous response. Omit for the first page.",
          ),
      }),
    },
    async ({ cardPublicId, cursor }) => {
      const params = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
      const data = await client.request(
        "GET",
        `/cards/${cardPublicId}/activities${params}`,
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "get_card_comment",
    {
      description:
        "Get a comment on a card, with its author's user ID and when it was created and last edited",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID"),
        commentPublicId: z.string().describe("The comment's public ID"),
      }),
    },
    async ({ cardPublicId, commentPublicId }) => {
      const data = await client.request(
        "GET",
        `/cards/${cardPublicId}/comments/${commentPublicId}`,
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "add_card_comment",
    {
      description: "Add a comment to a card",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID"),
        content: z.string().describe("Comment text"),
      }),
    },
    async ({ cardPublicId, content }) => {
      const data = await client.request(
        "POST",
        `/cards/${cardPublicId}/comments`,
        { comment: content },
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "update_card_comment",
    {
      description: "Update the text of an existing comment",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID"),
        commentPublicId: z.string().describe("The comment's public ID"),
        content: z.string().describe("New comment text"),
      }),
    },
    async ({ cardPublicId, commentPublicId, content }) => {
      const data = await client.request(
        "PATCH",
        `/cards/${cardPublicId}/comments/${commentPublicId}`,
        { comment: content },
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "delete_card_comment",
    {
      description: "Delete a comment from a card",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID"),
        commentPublicId: z.string().describe("The comment's public ID"),
      }),
    },
    async ({ cardPublicId, commentPublicId }) => {
      const data = await client.request(
        "DELETE",
        `/cards/${cardPublicId}/comments/${commentPublicId}`,
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "add_card_label",
    {
      description:
        "Add a label to a card. Does nothing if the card already has it",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID"),
        labelPublicId: z.string().describe("The label's public ID"),
      }),
    },
    async ({ cardPublicId, labelPublicId }) => {
      const data = await client.request(
        "PUT",
        `/cards/${cardPublicId}/labels/${labelPublicId}`,
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "remove_card_label",
    {
      description:
        "Remove a label from a card. Does nothing if the card doesn't have it",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID"),
        labelPublicId: z.string().describe("The label's public ID"),
      }),
    },
    async ({ cardPublicId, labelPublicId }) => {
      const data = await client.request(
        "DELETE",
        `/cards/${cardPublicId}/labels/${labelPublicId}`,
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "add_card_member",
    {
      description:
        "Assign a workspace member to a card. Does nothing if they're already assigned",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID"),
        memberPublicId: z.string().describe("The workspace member's public ID"),
      }),
    },
    async ({ cardPublicId, memberPublicId }) => {
      const data = await client.request(
        "PUT",
        `/cards/${cardPublicId}/members/${memberPublicId}`,
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "remove_card_member",
    {
      description:
        "Unassign a workspace member from a card. Does nothing if they aren't assigned",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID"),
        memberPublicId: z.string().describe("The workspace member's public ID"),
      }),
    },
    async ({ cardPublicId, memberPublicId }) => {
      const data = await client.request(
        "DELETE",
        `/cards/${cardPublicId}/members/${memberPublicId}`,
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );
}
