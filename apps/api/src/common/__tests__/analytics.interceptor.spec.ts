import { describe, expect, it } from "vitest";

import { eventName, requestSource } from "../analytics.interceptor.js";

describe("eventName", () => {
  it("names REST writes after the controller and handler", () => {
    expect(eventName("CardController", "create", {})).toBe("card.create");
    expect(eventName("CardChecklistController", "create", {})).toBe(
      "cardChecklist.create",
    );
  });

  it("names MCP tool calls after the tool", () => {
    const body = { method: "tools/call", params: { name: "create_card" } };
    expect(eventName("McpHttpController", "handle", body)).toBe(
      "mcp.create_card",
    );
    expect(
      eventName("McpHttpController", "handle", { method: "initialize" }),
    ).toBe("mcp.connect");
    expect(
      eventName("McpHttpController", "handle", { method: "tools/list" }),
    ).toBeNull();
  });
});

describe("requestSource", () => {
  it("tells web, API key and MCP requests apart", () => {
    expect(requestSource("/api/v1/mcp", { authorization: "Bearer x" })).toBe("mcp");
    expect(requestSource("/cards", { "x-api-key": "kan_x" })).toBe("api");
    expect(requestSource("/cards", { cookie: "session=x" })).toBe("web");
  });
});
