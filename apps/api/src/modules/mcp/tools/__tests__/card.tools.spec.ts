import type { TestingModule } from "@nestjs/testing";
import type { z } from "zod";
import { Test } from "@nestjs/testing";
import { MCP_TOOL_METADATA_KEY } from "@rekog/mcp-nest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CardService } from "../../../card/card.service.js";
import { CardTools } from "../card.tools.js";

const mockCardService = { create: vi.fn(), update: vi.fn() };
const user = { id: "user_1", name: "Henry" };

let cardTools: CardTools;

// A card as GET returns it: create and update now answer with the whole card.
const cardDetail = (
  publicId: string,
  priority: "urgent" | "high" | "medium" | "low" | null,
) => ({
  publicId,
  title: "Card",
  description: null,
  cardNumber: 1,
  index: 0,
  dueDate: null,
  priority,
  createdBy: "user_1",
  archivedAt: null,
  labels: [],
  attachments: [],
  checklists: [],
  list: {
    publicId: "list_1234567",
    name: "To do",
    board: {
      publicId: "board_123456",
      name: "Board",
      labels: [],
      lists: [],
      workspace: { publicId: "workspace_12", cardPrefix: "CARD" },
    },
  },
  members: [],
});

const parametersOf = (name: "createCard" | "updateCard") =>
  (
    Reflect.getMetadata(
      MCP_TOOL_METADATA_KEY,
      Object.getOwnPropertyDescriptor(CardTools.prototype, name)
        ?.value as object,
    ) as {
      parameters: z.ZodType;
    }
  ).parameters;

beforeEach(async () => {
  vi.clearAllMocks();

  const module: TestingModule = await Test.createTestingModule({
    providers: [CardTools, { provide: CardService, useValue: mockCardService }],
  }).compile();

  cardTools = module.get(CardTools);
});

describe("create_card", () => {
  it("passes the priority to the card service", async () => {
    mockCardService.create.mockResolvedValue(
      cardDetail("card_new1234", "high"),
    );

    await cardTools.createCard(
      {
        listPublicId: "list_1234567",
        title: "Card",
        description: "",
        labelPublicIds: [],
        memberPublicIds: [],
        position: "end",
        priority: "high",
      },
      undefined,
      { user },
    );

    expect(mockCardService.create).toHaveBeenCalledWith(
      expect.objectContaining({ priority: "high", userId: "user_1" }),
    );
  });

  it("only accepts the four priorities", () => {
    const parameters = parametersOf("createCard");
    const base = { listPublicId: "list_1234567", title: "Card" };

    for (const priority of ["urgent", "high", "medium", "low"])
      expect(parameters.safeParse({ ...base, priority }).success).toBe(true);
    expect(
      parameters.safeParse({ ...base, priority: "critical" }).success,
    ).toBe(false);
  });
});

describe("update_card", () => {
  it("passes a priority, or null to clear it, to the card service", async () => {
    mockCardService.update.mockResolvedValue(cardDetail("card_1234567", null));

    await cardTools.updateCard(
      { cardPublicId: "card_1234567", priority: "low" },
      undefined,
      { user },
    );
    await cardTools.updateCard(
      { cardPublicId: "card_1234567", priority: null },
      undefined,
      { user },
    );

    expect(mockCardService.update).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ priority: "low" }),
    );
    expect(mockCardService.update).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ priority: null }),
    );
  });

  it("accepts null and the four priorities, and rejects anything else", () => {
    const parameters = parametersOf("updateCard");
    const base = { cardPublicId: "card_1234567" };

    for (const priority of ["urgent", "high", "medium", "low", null])
      expect(parameters.safeParse({ ...base, priority }).success).toBe(true);
    expect(
      parameters.safeParse({ ...base, priority: "critical" }).success,
    ).toBe(false);
  });
});
