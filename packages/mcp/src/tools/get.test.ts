import type { McpServer } from "@modelcontextprotocol/server";
import { describe, expect, it, vi } from "vitest";

import type { KanClient } from "../client.js";
import { registerCardTools } from "./card.js";
import { registerChecklistTools } from "./checklist.js";
import { registerListTools } from "./list.js";
import { registerMemberTools } from "./member.js";

describe("get tools", () => {
  it.each([
    ["get_list", { listPublicId: "l1" }, "/lists/l1"],
    ["get_checklist", { checklistPublicId: "c1" }, "/checklists/c1"],
    [
      "get_card_comment",
      { cardPublicId: "k1", commentPublicId: "m1" },
      "/cards/k1/comments/m1",
    ],
    [
      "list_workspace_members",
      { workspacePublicId: "w1" },
      "/workspaces/w1/members",
    ],
  ])("%s GETs the right path", async (name, args, path) => {
    const tools = new Map<string, (...args: unknown[]) => unknown>();
    const server = {
      registerTool: (tool: string, ...rest: unknown[]) => {
        tools.set(tool, rest.at(-1) as (...args: unknown[]) => unknown);
      },
    } as unknown as McpServer;
    const request = vi.fn().mockResolvedValue({});
    const client: KanClient = { request };
    for (const register of [
      registerCardTools,
      registerChecklistTools,
      registerListTools,
      registerMemberTools,
    ])
      register(server, client);

    await tools.get(name)?.(args);

    expect(request).toHaveBeenCalledWith("GET", path);
  });
});
