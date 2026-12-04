import type { McpServer } from "@modelcontextprotocol/server";
import type { z } from "zod";
import { describe, expect, it, vi } from "vitest";

import type { KanClient } from "../client.js";
import { registerCardTools } from "./card.js";

describe("duplicate_card", () => {
  it("sends the backend's expected `listPublicId` field when a target list is given", async () => {
    const tools = new Map<string, (...args: unknown[]) => unknown>();
    const server = {
      registerTool: (name: string, ...args: unknown[]) => {
        tools.set(name, args.at(-1) as (...args: unknown[]) => unknown);
      },
    } as unknown as McpServer;
    const request = vi.fn().mockResolvedValueOnce({ publicId: "card-999999" });
    const client: KanClient = { request };

    registerCardTools(server, client);

    await tools.get("duplicate_card")?.({
      cardPublicId: "card-123456",
      targetListPublicId: "list-654321",
    });

    expect(request).toHaveBeenCalledWith(
      "POST",
      "/cards/card-123456/duplicate",
      {
        listPublicId: "list-654321",
        copyLabels: true,
        copyMembers: true,
        copyChecklists: true,
      },
    );
  });

  it("looks up the card's current list when no target list is given", async () => {
    const tools = new Map<string, (...args: unknown[]) => unknown>();
    const server = {
      registerTool: (name: string, ...args: unknown[]) => {
        tools.set(name, args.at(-1) as (...args: unknown[]) => unknown);
      },
    } as unknown as McpServer;
    const request = vi
      .fn()
      .mockResolvedValueOnce({ list: { publicId: "list-111111" } })
      .mockResolvedValueOnce({ publicId: "card-999999" });
    const client: KanClient = { request };

    registerCardTools(server, client);

    await tools.get("duplicate_card")?.({
      cardPublicId: "card-123456",
    });

    expect(request).toHaveBeenNthCalledWith(1, "GET", "/cards/card-123456");
    expect(request).toHaveBeenNthCalledWith(
      2,
      "POST",
      "/cards/card-123456/duplicate",
      {
        listPublicId: "list-111111",
        copyLabels: true,
        copyMembers: true,
        copyChecklists: true,
      },
    );
  });
});

function setup() {
  const tools = new Map<string, (...args: unknown[]) => unknown>();
  const server = {
    registerTool: (name: string, ...args: unknown[]) => {
      tools.set(name, args.at(-1) as (...args: unknown[]) => unknown);
    },
  } as unknown as McpServer;
  const request = vi.fn().mockResolvedValue({});
  registerCardTools(server, { request });
  return { tools, request };
}

describe("update_card", () => {
  it("forwards the position when moving a card", async () => {
    const { tools, request } = setup();

    await tools.get("update_card")?.({
      cardPublicId: "card-123456",
      listPublicId: "list-654321",
      index: 0,
    });

    expect(request).toHaveBeenCalledWith("PATCH", "/cards/card-123456", {
      listPublicId: "list-654321",
      index: 0,
    });
  });
});

describe("create_card", () => {
  it("sends an empty description when none is given", async () => {
    const { tools, request } = setup();

    await tools.get("create_card")?.({
      listPublicId: "list-654321",
      title: "New card",
    });

    expect(request).toHaveBeenCalledWith(
      "POST",
      "/cards",
      expect.objectContaining({ description: "" }),
    );
  });
});

describe("card priority", () => {
  const schemas = () => {
    const configs = new Map<string, { inputSchema: z.ZodType }>();
    const server = {
      registerTool: (name: string, config: { inputSchema: z.ZodType }) => {
        configs.set(name, config);
      },
    } as unknown as McpServer;
    registerCardTools(server, { request: vi.fn() });
    return configs;
  };

  it("is sent when creating a card", async () => {
    const { tools, request } = setup();

    await tools.get("create_card")?.({
      listPublicId: "list-654321",
      title: "New card",
      priority: "urgent",
    });

    expect(request).toHaveBeenCalledWith(
      "POST",
      "/cards",
      expect.objectContaining({ priority: "urgent" }),
    );
  });

  it("is left out of a new card's request when none is given", async () => {
    const { tools, request } = setup();

    await tools.get("create_card")?.({
      listPublicId: "list-654321",
      title: "New card",
    });

    expect(request.mock.calls[0]?.[2].priority).toBeUndefined();
  });

  it("is changed, cleared with null, or left alone when updating a card", async () => {
    const { tools, request } = setup();

    await tools.get("update_card")?.({
      cardPublicId: "card-123456",
      priority: "low",
    });
    await tools.get("update_card")?.({
      cardPublicId: "card-123456",
      priority: null,
    });
    await tools.get("update_card")?.({
      cardPublicId: "card-123456",
      title: "New",
    });

    expect(request).toHaveBeenNthCalledWith(1, "PATCH", "/cards/card-123456", {
      priority: "low",
    });
    expect(request).toHaveBeenNthCalledWith(2, "PATCH", "/cards/card-123456", {
      priority: null,
    });
    expect(request).toHaveBeenNthCalledWith(3, "PATCH", "/cards/card-123456", {
      title: "New",
    });
  });

  it("only accepts the four priorities, and null to clear it on update", () => {
    const configs = schemas();
    const create = configs.get("create_card")!.inputSchema;
    const update = configs.get("update_card")!.inputSchema;
    const base = { listPublicId: "list-654321", title: "Card" };

    for (const priority of ["urgent", "high", "medium", "low"]) {
      expect(create.safeParse({ ...base, priority }).success).toBe(true);
      expect(
        update.safeParse({ cardPublicId: "card-123456", priority }).success,
      ).toBe(true);
    }
    expect(
      update.safeParse({ cardPublicId: "card-123456", priority: null }).success,
    ).toBe(true);
    expect(create.safeParse({ ...base, priority: "critical" }).success).toBe(
      false,
    );
    expect(
      update.safeParse({ cardPublicId: "card-123456", priority: "critical" })
        .success,
    ).toBe(false);
  });
});
