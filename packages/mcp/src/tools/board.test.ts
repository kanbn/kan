import type { McpServer } from "@modelcontextprotocol/server";
import type { z } from "zod";
import { describe, expect, it, vi } from "vitest";

import type { KanClient } from "../client.js";
import { registerBoardTools } from "./board.js";

describe("create_board", () => {
  it("forwards documented input with the backend-required empty arrays", async () => {
    const tools = new Map<string, (...args: unknown[]) => unknown>();
    const server = {
      registerTool: (name: string, ...args: unknown[]) => {
        tools.set(name, args.at(-1) as (...args: unknown[]) => unknown);
      },
    } as unknown as McpServer;
    const request = vi.fn().mockResolvedValueOnce({ publicId: "board-123456" });
    const client: KanClient = { request };

    registerBoardTools(server, client);

    await tools.get("create_board")?.({
      workspacePublicId: "workspace-123456",
      name: "Private board",
      visibility: "private",
    });

    expect(request).toHaveBeenCalledWith(
      "POST",
      "/workspaces/workspace-123456/boards",
      {
        name: "Private board",
        slug: undefined,
        visibility: "private",
        lists: [],
        labels: [],
      },
    );
  });
});

describe("find_board_by_name", () => {
  it("resolves the workspace from GET /workspaces' nested membership shape", async () => {
    const tools = new Map<string, (...args: unknown[]) => unknown>();
    const server = {
      registerTool: (name: string, ...args: unknown[]) => {
        tools.set(name, args.at(-1) as (...args: unknown[]) => unknown);
      },
    } as unknown as McpServer;
    const request = vi
      .fn()
      .mockResolvedValueOnce({
        results: [
          { role: "admin", workspace: { publicId: "ws-123456", name: "Eng" } },
        ],
      })
      .mockResolvedValueOnce({
        results: [{ publicId: "board-123456", name: "Roadmap" }],
      });
    const client: KanClient = { request };

    registerBoardTools(server, client);

    const result = (await tools.get("find_board_by_name")?.({
      workspaceName: "eng",
      boardName: "roadmap",
    })) as { content: { text: string }[] };

    expect(request).toHaveBeenNthCalledWith(1, "GET", "/workspaces");
    expect(request).toHaveBeenNthCalledWith(
      2,
      "GET",
      "/workspaces/ws-123456/boards",
    );
    expect(JSON.parse(result.content[0]!.text)).toEqual({
      publicId: "board-123456",
      name: "Roadmap",
    });
  });
});

describe("update_board", () => {
  it("sends the favorite flag as `favorite` in the update payload", async () => {
    const tools = new Map<string, (...args: unknown[]) => unknown>();
    const server = {
      registerTool: (name: string, ...args: unknown[]) => {
        tools.set(name, args.at(-1) as (...args: unknown[]) => unknown);
      },
    } as unknown as McpServer;
    const request = vi.fn().mockResolvedValueOnce({ publicId: "board-123456" });
    const client: KanClient = { request };

    registerBoardTools(server, client);

    await tools.get("update_board")?.({
      boardPublicId: "board-123456",
      isFavorite: true,
    });

    expect(request).toHaveBeenCalledWith("PATCH", "/boards/board-123456", {
      name: undefined,
      slug: undefined,
      visibility: undefined,
      favorite: true,
    });
  });
});

describe("board priority filter", () => {
  const setup = () => {
    const tools = new Map<string, (...args: unknown[]) => unknown>();
    const configs = new Map<string, { inputSchema: z.ZodType }>();
    const server = {
      registerTool: (
        name: string,
        config: { inputSchema: z.ZodType },
        handler: (...args: unknown[]) => unknown,
      ) => {
        tools.set(name, handler);
        configs.set(name, config);
      },
    } as unknown as McpServer;
    const request = vi.fn().mockResolvedValue({});
    registerBoardTools(server, { request });
    return { tools, configs, request };
  };

  it("get_board sends every chosen priority, none included", async () => {
    const { tools, request } = setup();

    await tools.get("get_board")?.({
      boardPublicId: "board-123456",
      priorities: ["urgent", "none"],
    });

    expect(request).toHaveBeenCalledWith(
      "GET",
      "/boards/board-123456?priorities=urgent&priorities=none",
    );
  });

  it("get_board adds no filter when no priority is chosen", async () => {
    const { tools, request } = setup();

    await tools.get("get_board")?.({ boardPublicId: "board-123456" });

    expect(request).toHaveBeenCalledWith("GET", "/boards/board-123456");
  });

  it("get_board_by_slug sends the chosen priorities", async () => {
    const { tools, request } = setup();

    await tools.get("get_board_by_slug")?.({
      workspaceSlug: "acme",
      boardSlug: "roadmap",
      priorities: ["high", "low"],
    });
    await tools.get("get_board_by_slug")?.({
      workspaceSlug: "acme",
      boardSlug: "roadmap",
    });

    expect(request).toHaveBeenNthCalledWith(
      1,
      "GET",
      "/workspaces/acme/boards/roadmap?priorities=high&priorities=low",
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      "GET",
      "/workspaces/acme/boards/roadmap",
    );
  });

  it("only accepts the four priorities and none", () => {
    const { configs } = setup();

    for (const name of ["get_board", "get_board_by_slug"]) {
      const schema = configs.get(name)!.inputSchema;
      const base =
        name === "get_board"
          ? { boardPublicId: "board-123456" }
          : { workspaceSlug: "acme", boardSlug: "roadmap" };

      expect(
        schema.safeParse({
          ...base,
          priorities: ["urgent", "high", "medium", "low", "none"],
        }).success,
      ).toBe(true);
      expect(
        schema.safeParse({ ...base, priorities: ["critical"] }).success,
      ).toBe(false);
    }
  });
});
