import type { TestingModule } from "@nestjs/testing";
import { UnauthorizedException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { UserService } from "../../../user/user.service.js";
import { UserTools } from "../user.tools.js";

const mockUserService = { getUser: vi.fn(), update: vi.fn() };
const user = { id: "user_1", email: "henry@kan.bn" };

let tools: UserTools;

beforeEach(async () => {
  vi.clearAllMocks();

  const module: TestingModule = await Test.createTestingModule({
    providers: [UserTools, { provide: UserService, useValue: mockUserService }],
  }).compile();

  tools = module.get(UserTools);
});

describe("UserTools", () => {
  it("passes the authenticated MCP user's id through to getCurrentUser", async () => {
    mockUserService.getUser.mockResolvedValue({
      id: "user_1",
      email: "henry@kan.bn",
      name: "Henry",
      image: null,
      hasPassword: true,
      hasMagicLinkAccount: false,
      apiKey: { prefix: null },
      stripeCustomerId: "cus_123",
    });

    const result = await tools.getCurrentUser({}, undefined, { user });

    expect(result).not.toHaveProperty("stripeCustomerId");

    expect(mockUserService.getUser).toHaveBeenCalledWith({ userId: "user_1" });
  });

  it("passes the authenticated MCP user's id and args through to updateCurrentUser", async () => {
    mockUserService.update.mockResolvedValue({
      id: "user_1",
      email: "henry@kan.bn",
      name: "New",
      image: null,
      hasPassword: true,
      hasMagicLinkAccount: false,
      apiKey: null,
    });

    await tools.updateCurrentUser({ name: "New" }, undefined, { user });

    expect(mockUserService.update).toHaveBeenCalledWith({
      userId: "user_1",
      name: "New",
    });
  });

  it("rejects requests without an authenticated MCP user", async () => {
    await expect(
      tools.getCurrentUser({}, undefined, undefined),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
