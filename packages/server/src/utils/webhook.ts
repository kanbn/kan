import crypto from "crypto";
import { lookup } from "dns/promises";
import { BlockList, isIP } from "net";
import { z } from "zod";

import type { dbClient } from "@kan/db/client";
import type { WebhookEvent } from "@kan/db/schema";
import * as webhookRepo from "@kan/db/repository/webhook.repo";
import { createLogger } from "@kan/logger";

const log = createLogger("webhook");

export type WebhookEventType = WebhookEvent;

export interface WebhookPayload {
  event: WebhookEventType;
  timestamp: string;
  data: {
    card: {
      id: string;
      publicId: string;
      title: string;
      description?: string | null;
      dueDate?: string | null; // ISO string after JSON serialization
      listId: string;
      boardId: string;
    };
    board?: {
      id: string;
      name: string;
    };
    list?: {
      id: string;
      name: string;
    };
    user?: {
      id: string;
      name: string | null;
    };
    changes?: Record<string, { from: unknown; to: unknown }>;
  };
}

function generateSignature(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

// Loopback, private, link-local (incl. cloud metadata), CGNAT and other
// reserved ranges that a webhook must never reach.
const blockedRanges = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blockedRanges.addSubnet(net, prefix, "ipv4");
}
for (const [net, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blockedRanges.addSubnet(net, prefix, "ipv6");
}

/** Unwraps IPv4-mapped IPv6 (::ffff:a.b.c.d or ::ffff:7f00:1) to IPv4. */
function unmapIPv4(ip: string): string {
  const mapped = /^::ffff:(.+)$/i.exec(ip)?.[1];
  if (!mapped) return ip;
  if (isIP(mapped) === 4) return mapped;
  const [hi = "", lo = ""] = mapped.split(":");
  const n = (parseInt(hi, 16) << 16) | parseInt(lo, 16);
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
}

/** True if `ip` is a public address. */
export function isPublicIp(ip: string): boolean {
  const addr = unmapIPv4(ip);
  const family = isIP(addr);
  if (family === 0) return false;
  return !blockedRanges.check(addr, family === 4 ? "ipv4" : "ipv6");
}

// Link-local (169.254.0.0/16, fe80::/10) holds cloud metadata endpoints, so it
// stays blocked even when WEBHOOK_ALLOW_PRIVATE_IPS is set.
const linkLocal = new BlockList();
linkLocal.addSubnet("169.254.0.0", 16, "ipv4");
linkLocal.addSubnet("fe80::", 10, "ipv6");

/**
 * True if a webhook may be delivered to `ip`. Self-hosters can set
 * WEBHOOK_ALLOW_PRIVATE_IPS=true to reach services on their own network.
 * Never set it on a multi-tenant instance.
 */
function isAllowedIp(ip: string): boolean {
  if (isPublicIp(ip)) return true;
  if (process.env.WEBHOOK_ALLOW_PRIVATE_IPS !== "true") return false;
  const addr = unmapIPv4(ip);
  const family = isIP(addr);
  if (family === 0) return false;
  return !linkLocal.check(addr, family === 4 ? "ipv4" : "ipv6");
}

/** URL hostname without the brackets URL keeps around IPv6 literals. */
const hostOf = (url: string) =>
  new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, "");

/**
 * Zod schema for webhook URLs with SSRF mitigation.
 * Requires HTTPS and blocks localhost, cloud metadata hostnames and any IP
 * literal outside public address space. Hostnames are also resolved and
 * checked at delivery time (see sendWebhookToUrl).
 */
export const webhookUrlSchema = z
  .string()
  .url()
  .max(2048)
  .refine(
    (url) => {
      try {
        return new URL(url).protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Only HTTPS URLs are allowed" },
  )
  .refine(
    (url) => {
      try {
        const host = hostOf(url);
        return !(host === "localhost" || host.endsWith(".localhost"));
      } catch {
        return false;
      }
    },
    { message: "Localhost URLs are not allowed" },
  )
  .refine(
    (url) => {
      try {
        const host = hostOf(url);
        return !(
          host === "169.254.169.254" || host === "metadata.google.internal"
        );
      } catch {
        return false;
      }
    },
    { message: "Cloud metadata endpoints are not allowed" },
  )
  .refine(
    (url) => {
      try {
        const host = hostOf(url);
        return !isIP(host) || isAllowedIp(host);
      } catch {
        return false;
      }
    },
    { message: "Private IP addresses are not allowed" },
  );

/**
 * Resolves the hostname and fails if any address it points at is not public,
 * so a DNS name can't be used to reach internal services.
 */
async function resolvesToPublicIps(url: string): Promise<boolean> {
  const host = hostOf(url);
  if (isIP(host)) return isAllowedIp(host);
  try {
    const addresses = await lookup(host, { all: true, verbatim: true });
    return (
      addresses.length > 0 && addresses.every((a) => isAllowedIp(a.address))
    );
  } catch {
    return false;
  }
}

/**
 * Send a webhook payload to a specific URL.
 *
 * SSRF note: URL validation (HTTPS-only, no private IPs, no cloud metadata)
 * is enforced at webhook creation via webhookUrlSchema and again here, where
 * the hostname is also resolved and redirects are refused, so neither a DNS
 * name nor a 3xx can point delivery at an internal address.
 *
 * ponytail: the resolved IP isn't pinned for the request, so a DNS rebind
 * between lookup and connect could still slip through. Pin it with an undici
 * Agent `connect.lookup` if that becomes a realistic threat.
 */
export async function sendWebhookToUrl(
  url: string,
  secret: string | undefined,
  payload: WebhookPayload,
): Promise<{ success: boolean; statusCode?: number; error?: string }> {
  const result = webhookUrlSchema.safeParse(url);
  if (!result.success) {
    return { success: false, error: result.error.issues[0]?.message };
  }

  if (!(await resolvesToPublicIps(url))) {
    return { success: false, error: "Private IP addresses are not allowed" };
  }

  const body = JSON.stringify(payload);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Webhook-Event": payload.event,
    "X-Webhook-Timestamp": payload.timestamp,
  };

  if (secret) {
    headers["X-Webhook-Signature"] = generateSignature(body, secret);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body,
      signal: controller.signal,
      redirect: "manual",
    });

    clearTimeout(timeoutId);

    if (response.status >= 300 && response.status < 400) {
      return {
        success: false,
        statusCode: response.status,
        error: "Redirects are not allowed",
      };
    }

    if (!response.ok) {
      return {
        success: false,
        statusCode: response.status,
        error: `${response.status} ${response.statusText}`,
      };
    }

    return { success: true, statusCode: response.status };
  } catch (error) {
    clearTimeout(timeoutId);

    if (error instanceof Error && error.name === "AbortError") {
      return { success: false, error: "Request timed out" };
    }

    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

// Never throws, so callers can fire and forget.
export async function sendWebhooksForWorkspace(
  db: dbClient,
  workspaceId: number,
  payload: WebhookPayload,
): Promise<void> {
  try {
    const allWebhooks = await webhookRepo.getActiveByWorkspaceId(
      db,
      workspaceId,
    );
    const webhooksForEvent = allWebhooks.filter((w) =>
      w.events.includes(payload.event),
    );

    const promises = webhooksForEvent.map((webhook) =>
      sendWebhookToUrl(webhook.url, webhook.secret ?? undefined, payload).then(
        (result) => {
          if (!result.success) {
            log.error(
              {
                url: webhook.url,
                event: payload.event,
                error: result.error,
                statusCode: result.statusCode,
              },
              "Webhook delivery failed",
            );
          } else {
            log.info(
              {
                url: webhook.url,
                event: payload.event,
                statusCode: result.statusCode,
              },
              "Webhook delivered",
            );
          }
        },
      ),
    );

    await Promise.allSettled(promises);
  } catch (error) {
    log.error(
      { err: error, workspaceId },
      "Failed to send webhooks for workspace",
    );
  }
}

export function createCardWebhookPayload(
  event: WebhookEventType,
  card: {
    id: string;
    publicId: string;
    title: string;
    description?: string | null;
    dueDate?: Date | null;
    listId: string;
  },
  context: {
    boardId: string;
    boardName?: string;
    listName?: string;
    user?: {
      id: string;
      name: string | null;
    };
    changes?: Record<string, { from: unknown; to: unknown }>;
  },
): WebhookPayload {
  return {
    event,
    timestamp: new Date().toISOString(),
    data: {
      card: {
        id: card.id,
        publicId: card.publicId,
        title: card.title,
        description: card.description,
        dueDate: card.dueDate?.toISOString() ?? null,
        listId: card.listId,
        boardId: context.boardId,
      },
      board: context.boardName
        ? { id: context.boardId, name: context.boardName }
        : undefined,
      list: context.listName
        ? { id: card.listId, name: context.listName }
        : undefined,
      user: context.user,
      changes: context.changes,
    },
  };
}
