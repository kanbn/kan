import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as webhookRepo from "@kan/db/repository/webhook.repo";

import type { WebhookPayload } from "./webhook";
import {
  createCardWebhookPayload,
  isPublicIp,
  sendWebhooksForWorkspace,
  sendWebhookToUrl,
  webhookUrlSchema,
} from "./webhook";

const { mockLogger } = vi.hoisted(() => ({
  mockLogger: {
    error: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@kan/db/repository/webhook.repo", () => ({
  getActiveByWorkspaceId: vi.fn(),
}));

vi.mock("@kan/logger", () => ({
  createLogger: vi.fn(() => mockLogger),
}));

const { mockLookup } = vi.hoisted(() => ({ mockLookup: vi.fn() }));
vi.mock("dns/promises", () => ({ lookup: mockLookup }));

const mockGetActiveByWorkspaceId =
  webhookRepo.getActiveByWorkspaceId as ReturnType<typeof vi.fn>;

describe("webhook utilities", () => {
  beforeEach(() => {
    mockLookup.mockReset();
    mockLookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2024-01-15T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("createCardWebhookPayload", () => {
    it("creates a payload with required card fields", () => {
      const payload = createCardWebhookPayload(
        "card.created",
        {
          id: "card-123",
          publicId: "card-pub-123",
          title: "Test Card",
          listId: "list-456",
        },
        {
          boardId: "board-789",
        },
      );

      expect(payload.event).toBe("card.created");
      expect(payload.timestamp).toBe("2024-01-15T12:00:00.000Z");
      expect(payload.data.card).toEqual({
        id: "card-123",
        publicId: "card-pub-123",
        title: "Test Card",
        description: undefined,
        dueDate: null,
        listId: "list-456",
        boardId: "board-789",
      });
      expect(payload.data.card.publicId).toBe("card-pub-123");
    });

    it("includes optional card fields when provided", () => {
      const dueDate = new Date("2024-02-01T10:00:00.000Z");
      const payload = createCardWebhookPayload(
        "card.updated",
        {
          id: "card-123",
          publicId: "card-pub-123",
          title: "Test Card",
          description: "A description",
          dueDate,
          listId: "list-456",
        },
        {
          boardId: "board-789",
        },
      );

      expect(payload.data.card.description).toBe("A description");
      expect(payload.data.card.dueDate).toBe("2024-02-01T10:00:00.000Z");
    });

    it("includes board context when provided", () => {
      const payload = createCardWebhookPayload(
        "card.created",
        {
          id: "card-123",
          publicId: "card-pub-123",
          title: "Test Card",
          listId: "list-456",
        },
        {
          boardId: "board-789",
          boardName: "My Board",
        },
      );

      expect(payload.data.board).toEqual({
        id: "board-789",
        name: "My Board",
      });
    });

    it("includes list context when provided", () => {
      const payload = createCardWebhookPayload(
        "card.created",
        {
          id: "card-123",
          publicId: "card-pub-123",
          title: "Test Card",
          listId: "list-456",
        },
        {
          boardId: "board-789",
          listName: "To Do",
        },
      );

      expect(payload.data.list).toEqual({
        id: "list-456",
        name: "To Do",
      });
    });

    it("includes user context when provided", () => {
      const payload = createCardWebhookPayload(
        "card.created",
        {
          id: "card-123",
          publicId: "card-pub-123",
          title: "Test Card",
          listId: "list-456",
        },
        {
          boardId: "board-789",
          user: {
            id: "user-111",
            name: "John Doe",
          },
        },
      );

      expect(payload.data.user).toEqual({
        id: "user-111",
        name: "John Doe",
      });
    });

    it("includes changes for card.updated events", () => {
      const payload = createCardWebhookPayload(
        "card.updated",
        {
          id: "card-123",
          publicId: "card-pub-123",
          title: "Updated Title",
          listId: "list-456",
        },
        {
          boardId: "board-789",
          changes: {
            title: { from: "Old Title", to: "Updated Title" },
          },
        },
      );

      expect(payload.data.changes).toEqual({
        title: { from: "Old Title", to: "Updated Title" },
      });
    });

    it("preserves public list IDs in moved payloads", () => {
      const payload = createCardWebhookPayload(
        "card.moved",
        {
          id: "card-123",
          publicId: "card-pub-123",
          title: "Moved Card",
          listId: "list-public-done",
        },
        {
          boardId: "board-789",
          listName: "Done",
          changes: {
            listId: { from: "list-public-backlog", to: "list-public-done" },
          },
        },
      );

      expect(payload.data.card.listId).toBe("list-public-done");
      expect(payload.data.list).toEqual({
        id: "list-public-done",
        name: "Done",
      });
      expect(payload.data.changes).toEqual({
        listId: { from: "list-public-backlog", to: "list-public-done" },
      });
    });
  });

  describe("sendWebhookToUrl", () => {
    const originalFetch = global.fetch;

    beforeEach(() => {
      global.fetch = vi.fn();
    });

    afterEach(() => {
      global.fetch = originalFetch;
    });

    const mockPayload: WebhookPayload = {
      event: "card.created",
      timestamp: "2024-01-15T12:00:00.000Z",
      data: {
        card: {
          id: "card-123",
          publicId: "card-pub-123",
          title: "Test Card",
          listId: "list-456",
          boardId: "board-789",
        },
      },
    };

    describe("SSRF protection", () => {
      it("blocks HTTP URLs", async () => {
        const result = await sendWebhookToUrl(
          "http://example.com/webhook",
          undefined,
          mockPayload,
        );
        expect(result.success).toBe(false);
        expect(result.error).toContain("HTTPS");
        expect(global.fetch).not.toHaveBeenCalled();
      });

      it("blocks localhost", async () => {
        const result = await sendWebhookToUrl(
          "https://localhost/webhook",
          undefined,
          mockPayload,
        );
        expect(result.success).toBe(false);
        expect(result.error).toContain("Localhost");
        expect(global.fetch).not.toHaveBeenCalled();
      });

      it("blocks 127.0.0.1", async () => {
        const result = await sendWebhookToUrl(
          "https://127.0.0.1/webhook",
          undefined,
          mockPayload,
        );
        expect(result.success).toBe(false);
        expect(global.fetch).not.toHaveBeenCalled();
      });

      it("blocks cloud metadata endpoint", async () => {
        const result = await sendWebhookToUrl(
          "https://169.254.169.254/latest/meta-data/",
          undefined,
          mockPayload,
        );
        expect(result.success).toBe(false);
        expect(result.error).toContain("metadata");
        expect(global.fetch).not.toHaveBeenCalled();
      });

      it("blocks private 10.x.x.x IPs", async () => {
        const result = await sendWebhookToUrl(
          "https://10.0.0.1/webhook",
          undefined,
          mockPayload,
        );
        expect(result.success).toBe(false);
        expect(result.error).toContain("Private");
        expect(global.fetch).not.toHaveBeenCalled();
      });

      it("blocks private 192.168.x.x IPs", async () => {
        const result = await sendWebhookToUrl(
          "https://192.168.1.1/webhook",
          undefined,
          mockPayload,
        );
        expect(result.success).toBe(false);
        expect(global.fetch).not.toHaveBeenCalled();
      });

      it("blocks other loopback, link-local and IPv6 private literals", async () => {
        for (const url of [
          "https://127.0.0.2/webhook",
          "https://169.254.1.1/webhook",
          "https://100.64.0.1/webhook",
          "https://[::1]/webhook",
          "https://[::ffff:127.0.0.1]/webhook",
          "https://[fd00::1]/webhook",
          "https://[fe80::1]/webhook",
        ]) {
          const result = await sendWebhookToUrl(url, undefined, mockPayload);
          expect(result.success, url).toBe(false);
        }
        expect(global.fetch).not.toHaveBeenCalled();
      });

      it("blocks hostnames that resolve to a private address", async () => {
        mockLookup.mockResolvedValueOnce([
          { address: "93.184.216.34", family: 4 },
          { address: "169.254.169.254", family: 4 },
        ]);
        const result = await sendWebhookToUrl(
          "https://internal.example.com/hook",
          undefined,
          mockPayload,
        );
        expect(result.success).toBe(false);
        expect(result.error).toContain("Private");
        expect(global.fetch).not.toHaveBeenCalled();
      });

      it("blocks hostnames that don't resolve", async () => {
        mockLookup.mockRejectedValueOnce(new Error("ENOTFOUND"));
        const result = await sendWebhookToUrl(
          "https://nope.example.com/hook",
          undefined,
          mockPayload,
        );
        expect(result.success).toBe(false);
        expect(global.fetch).not.toHaveBeenCalled();
      });

      it("does not follow redirects", async () => {
        (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
          ok: false,
          status: 302,
          statusText: "Found",
        });
        const result = await sendWebhookToUrl(
          "https://example.com/webhook",
          undefined,
          mockPayload,
        );
        expect(result.success).toBe(false);
        expect(result.error).toContain("Redirects");
        expect(global.fetch).toHaveBeenCalledWith(
          "https://example.com/webhook",
          expect.objectContaining({ redirect: "manual" }),
        );
      });

      it("allows valid HTTPS URLs", async () => {
        (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
          ok: true,
          status: 200,
        });
        const result = await sendWebhookToUrl(
          "https://example.com/webhook",
          undefined,
          mockPayload,
        );
        expect(result.success).toBe(true);
        expect(global.fetch).toHaveBeenCalled();
      });
    });

    it("sends POST request with correct headers", async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: true,
        status: 200,
      });

      await sendWebhookToUrl(
        "https://example.com/webhook",
        undefined,
        mockPayload,
      );

      expect(global.fetch).toHaveBeenCalledWith(
        "https://example.com/webhook",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            "Content-Type": "application/json",
            "X-Webhook-Event": "card.created",
            "X-Webhook-Timestamp": "2024-01-15T12:00:00.000Z",
          }),
          body: JSON.stringify(mockPayload),
        }),
      );
    });

    it("includes signature header when secret is provided", async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: true,
        status: 200,
      });

      await sendWebhookToUrl(
        "https://example.com/webhook",
        "my-secret",
        mockPayload,
      );

      expect(global.fetch).toHaveBeenCalledWith(
        "https://example.com/webhook",
        expect.objectContaining({
          headers: expect.objectContaining({
            "X-Webhook-Signature": expect.stringMatching(/^[a-f0-9]{64}$/),
          }),
        }),
      );
    });

    it("returns success for 2xx responses", async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: true,
        status: 200,
      });

      const result = await sendWebhookToUrl(
        "https://example.com/webhook",
        undefined,
        mockPayload,
      );

      expect(result).toEqual({ success: true, statusCode: 200 });
    });

    it("returns failure for non-2xx responses", async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
      });

      const result = await sendWebhookToUrl(
        "https://example.com/webhook",
        undefined,
        mockPayload,
      );

      expect(result).toEqual({
        success: false,
        statusCode: 500,
        error: "500 Internal Server Error",
      });
    });

    it("returns failure on network error", async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error("Network error"),
      );

      const result = await sendWebhookToUrl(
        "https://example.com/webhook",
        undefined,
        mockPayload,
      );

      expect(result).toEqual({
        success: false,
        error: "Network error",
      });
    });

    it("returns timeout error when request takes too long", async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            setTimeout(() => {
              const error = new Error("Aborted");
              error.name = "AbortError";
              reject(error);
            }, 15000);
          }),
      );

      const resultPromise = sendWebhookToUrl(
        "https://example.com/webhook",
        undefined,
        mockPayload,
      );

      await vi.advanceTimersByTimeAsync(15000);

      const result = await resultPromise;
      expect(result).toEqual({
        success: false,
        error: "Request timed out",
      });
    });
  });

  describe("sendWebhooksForWorkspace", () => {
    const originalFetch = global.fetch;

    beforeEach(() => {
      global.fetch = vi.fn();
    });

    afterEach(() => {
      global.fetch = originalFetch;
    });

    const mockDb = {} as Parameters<typeof sendWebhooksForWorkspace>[0];

    const mockPayload: WebhookPayload = {
      event: "card.created",
      timestamp: "2024-01-15T12:00:00.000Z",
      data: {
        card: {
          id: "card-123",
          publicId: "card-pub-123",
          title: "Test Card",
          listId: "list-456",
          boardId: "board-789",
        },
      },
    };

    it("sends to all active webhooks subscribed to the event", async () => {
      mockGetActiveByWorkspaceId.mockResolvedValueOnce([
        {
          id: 1,
          publicId: "wh-1",
          url: "https://example.com/webhook1",
          secret: "secret1",
          events: ["card.created", "card.updated"],
          active: true,
        },
        {
          id: 2,
          publicId: "wh-2",
          url: "https://example.com/webhook2",
          secret: null,
          events: ["card.created"],
          active: true,
        },
      ]);

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        status: 200,
      });

      await sendWebhooksForWorkspace(mockDb, 1, mockPayload);

      // getActiveByWorkspaceId fetches all active webhooks; event filtering is client-side
      expect(mockGetActiveByWorkspaceId).toHaveBeenCalledWith(mockDb, 1);
      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(global.fetch).toHaveBeenCalledWith(
        "https://example.com/webhook1",
        expect.any(Object),
      );
      expect(global.fetch).toHaveBeenCalledWith(
        "https://example.com/webhook2",
        expect.any(Object),
      );
    });

    it("does not send when no webhooks match the event (client-side filtering)", async () => {
      mockGetActiveByWorkspaceId.mockResolvedValueOnce([]);

      await sendWebhooksForWorkspace(mockDb, 1, mockPayload);

      expect(mockGetActiveByWorkspaceId).toHaveBeenCalledWith(mockDb, 1);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("continues sending to other webhooks when one fails", async () => {
      mockGetActiveByWorkspaceId.mockResolvedValueOnce([
        {
          id: 1,
          publicId: "wh-1",
          url: "https://example.com/webhook1",
          secret: null,
          events: ["card.created"],
          active: true,
        },
        {
          id: 2,
          publicId: "wh-2",
          url: "https://example.com/webhook2",
          secret: null,
          events: ["card.created"],
          active: true,
        },
      ]);

      (global.fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({ ok: false, status: 500, statusText: "Error" })
        .mockResolvedValueOnce({ ok: true, status: 200 });

      await sendWebhooksForWorkspace(mockDb, 1, mockPayload);

      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          url: "https://example.com/webhook1",
          event: "card.created",
          error: "500 Error",
          statusCode: 500,
        }),
        "Webhook delivery failed",
      );
    });

    it("handles empty webhook list", async () => {
      mockGetActiveByWorkspaceId.mockResolvedValueOnce([]);

      await sendWebhooksForWorkspace(mockDb, 1, mockPayload);

      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("catches and logs DB errors without throwing", async () => {
      mockGetActiveByWorkspaceId.mockRejectedValueOnce(
        new Error("DB connection failed"),
      );

      // Should not throw — the try/catch absorbs the error
      await expect(
        sendWebhooksForWorkspace(mockDb, 1, mockPayload),
      ).resolves.toBeUndefined();

      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          err: expect.any(Error),
          workspaceId: 1,
        }),
        "Failed to send webhooks for workspace",
      );
    });
  });

  describe("webhookUrlSchema", () => {
    it("accepts valid HTTPS URLs", () => {
      expect(
        webhookUrlSchema.safeParse("https://example.com/webhook").success,
      ).toBe(true);
    });

    it("rejects HTTP URLs", () => {
      const result = webhookUrlSchema.safeParse("http://example.com/webhook");
      expect(result.success).toBe(false);
    });

    it("rejects localhost", () => {
      const result = webhookUrlSchema.safeParse("https://localhost/webhook");
      expect(result.success).toBe(false);
    });

    it("rejects private IPs", () => {
      expect(
        webhookUrlSchema.safeParse("https://10.0.0.1/webhook").success,
      ).toBe(false);
      expect(
        webhookUrlSchema.safeParse("https://192.168.1.1/webhook").success,
      ).toBe(false);
    });

    it("rejects bracketed IPv6 loopback and mapped IPv4", () => {
      expect(webhookUrlSchema.safeParse("https://[::1]/webhook").success).toBe(
        false,
      );
      expect(
        webhookUrlSchema.safeParse("https://[::ffff:10.0.0.1]/webhook").success,
      ).toBe(false);
    });

    it("accepts public IP literals", () => {
      expect(
        webhookUrlSchema.safeParse("https://93.184.216.34/webhook").success,
      ).toBe(true);
      expect(
        webhookUrlSchema.safeParse("https://[2606:4700::1111]/webhook").success,
      ).toBe(true);
    });

    it("rejects cloud metadata endpoints", () => {
      expect(
        webhookUrlSchema.safeParse("https://169.254.169.254/latest").success,
      ).toBe(false);
    });
  });

  describe("isPublicIp", () => {
    it("classifies addresses", () => {
      expect(isPublicIp("8.8.8.8")).toBe(true);
      expect(isPublicIp("2606:4700::1111")).toBe(true);
      for (const ip of [
        "127.0.0.1",
        "10.1.2.3",
        "172.31.0.1",
        "192.168.0.1",
        "169.254.169.254",
        "0.0.0.0",
        "::1",
        "::",
        "fd12::1",
        "::ffff:7f00:1",
        "::ffff:192.168.1.1",
        "not-an-ip",
      ]) {
        expect(isPublicIp(ip), ip).toBe(false);
      }
    });
  });

  describe("WEBHOOK_ALLOW_PRIVATE_IPS", () => {
    afterEach(() => {
      delete process.env.WEBHOOK_ALLOW_PRIVATE_IPS;
    });

    it("blocks private addresses by default", () => {
      expect(webhookUrlSchema.safeParse("https://10.0.0.5/hook").success).toBe(
        false,
      );
    });

    it("allows private addresses when set", async () => {
      process.env.WEBHOOK_ALLOW_PRIVATE_IPS = "true";
      expect(webhookUrlSchema.safeParse("https://10.0.0.5/hook").success).toBe(
        true,
      );
      expect(webhookUrlSchema.safeParse("https://[fd00::1]/hook").success).toBe(
        true,
      );

      const originalFetch = global.fetch;
      global.fetch = vi.fn().mockResolvedValueOnce({ ok: true, status: 200 });
      mockLookup.mockResolvedValueOnce([
        { address: "192.168.1.20", family: 4 },
      ]);
      const result = await sendWebhookToUrl(
        "https://n8n.home.lan/hook",
        undefined,
        {
          event: "card.created",
          timestamp: "2024-01-15T12:00:00.000Z",
          data: {
            card: {
              id: "c",
              publicId: "c",
              title: "t",
              listId: "l",
              boardId: "b",
            },
          },
        },
      );
      global.fetch = originalFetch;
      expect(result.success).toBe(true);
    });

    it("still blocks link-local and metadata addresses when set", () => {
      process.env.WEBHOOK_ALLOW_PRIVATE_IPS = "true";
      for (const url of [
        "https://169.254.169.254/latest",
        "https://169.254.10.10/hook",
        "https://[fe80::1]/hook",
        "https://[::ffff:169.254.169.254]/hook",
        "https://[::ffff:a9fe:a9fe]/hook",
      ]) {
        expect(webhookUrlSchema.safeParse(url).success, url).toBe(false);
      }
    });
  });
});
