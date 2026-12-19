import crypto from "crypto";
import { lookup } from "dns/promises";
import { request } from "https";
import { BlockList, isIP } from "net";
import type { LookupFunction } from "net";
import { z } from "zod";

import type { dbClient } from "@kan/db/client";
import type { WebhookEvent } from "@kan/db/schema";
import * as webhookRepo from "@kan/db/repository/webhook.repo";
import { createLogger } from "@kan/logger";

const log = createLogger("webhook");

export type WebhookEventType = WebhookEvent;

type WebhookCardCover =
  | { kind: "colour"; colourCode: string; size: "normal" | "full" }
  | { kind: "attachment"; attachmentPublicId: string; size: "normal" | "full" }
  | null;

export interface WebhookPayload {
  // Unique per event, so receivers can drop duplicates.
  id: string;
  event: WebhookEventType;
  timestamp: string;
  data: {
    card: {
      publicId: string;
      title: string;
      description?: string | null;
      dueDate?: string | null; // ISO string after JSON serialization
      cover?: WebhookCardCover;
      listPublicId: string;
      boardPublicId: string;
    };
    board?: {
      publicId: string;
      name: string;
    };
    list?: {
      publicId: string;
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
  ["::", 96], // unspecified, loopback and IPv4-compatible
  ["::ffff:0:0:0", 96], // IPv4-translated
  ["64:ff9b::", 96],
  ["2002::", 16], // 6to4 embeds an IPv4 address
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
] as const) {
  blockedRanges.addSubnet(net, prefix, "ipv6");
}

// What WEBHOOK_ALLOW_PRIVATE_IPS opens up: LAN ranges only, never loopback,
// link-local or cloud metadata.
const privateRanges = new BlockList();
for (const [net, prefix] of [
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const) {
  privateRanges.addSubnet(net, prefix, "ipv4");
}
privateRanges.addSubnet("fc00::", 7, "ipv6");

/** Unwraps IPv4-mapped IPv6 (::ffff:a.b.c.d or ::ffff:7f00:1) to IPv4. */
function unmapIPv4(ip: string): string {
  const mapped =
    /^::ffff:(\d+\.\d+\.\d+\.\d+|[0-9a-f]{1,4}:[0-9a-f]{1,4})$/i.exec(ip)?.[1];
  if (!mapped) return ip;
  if (isIP(mapped) === 4) return mapped;
  const [hi = "", lo = ""] = mapped.split(":");
  const n = (parseInt(hi, 16) << 16) | parseInt(lo, 16);
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
}

function inList(list: BlockList, ip: string): boolean {
  const addr = unmapIPv4(ip);
  const family = isIP(addr);
  return family !== 0 && list.check(addr, family === 4 ? "ipv4" : "ipv6");
}

/** True if `ip` is a public address. */
export function isPublicIp(ip: string): boolean {
  return isIP(unmapIPv4(ip)) !== 0 && !inList(blockedRanges, ip);
}

/**
 * True if a webhook may be delivered to `ip`. Self-hosters can set
 * WEBHOOK_ALLOW_PRIVATE_IPS=true to reach services on their own network.
 * Never set it on a multi-tenant instance.
 */
function isAllowedIp(ip: string): boolean {
  if (isPublicIp(ip)) return true;
  return (
    process.env.WEBHOOK_ALLOW_PRIVATE_IPS === "true" &&
    inList(privateRanges, ip)
  );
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

/** A delivery failure whose message is safe to show as-is. */
class DeliveryError extends Error {}

/**
 * DNS lookup for the delivery socket that refuses disallowed addresses. The
 * check and the connection use the same resolution, so DNS rebinding can't
 * swap in an internal address after the check.
 */
const checkedLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { all: true, verbatim: true }).then(
    (addresses) => {
      const first = addresses[0];
      if (!first) {
        callback(new DeliveryError("Could not resolve webhook host"), "", 4);
      } else if (!addresses.every((a) => isAllowedIp(a.address))) {
        callback(
          new DeliveryError("Private IP addresses are not allowed"),
          "",
          4,
        );
      } else if (options.all) {
        callback(null, addresses);
      } else {
        callback(null, first.address, first.family);
      }
    },
    () => callback(new DeliveryError("Could not resolve webhook host"), "", 4),
  );
};

/** POSTs without following redirects, connecting only to allowed addresses. */
function post(
  url: string,
  headers: Record<string, string>,
  body: string,
): Promise<{ status: number; statusText: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      { method: "POST", headers, lookup: checkedLookup, agent: false },
      (res) => {
        res.resume();
        resolve({
          status: res.statusCode ?? 0,
          statusText: res.statusMessage ?? "",
        });
      },
    );
    const timer = setTimeout(() => {
      req.destroy();
      reject(new DeliveryError("Request timed out"));
    }, 10000);
    req.on("error", reject);
    req.on("close", () => clearTimeout(timer));
    req.end(body);
  });
}

/**
 * Send a webhook payload to a specific URL.
 *
 * SSRF note: the URL is validated (HTTPS-only, no private IP literals, no
 * cloud metadata) at webhook creation via webhookUrlSchema and again here.
 * Hostnames are checked as they're resolved for the connection, and
 * redirects are never followed.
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

  const body = JSON.stringify(payload);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Content-Length": String(Buffer.byteLength(body)),
    "X-Webhook-Event": payload.event,
    "X-Webhook-Timestamp": payload.timestamp,
  };

  if (secret) {
    headers["X-Webhook-Signature"] = generateSignature(body, secret);
  }

  try {
    const response = await post(url, headers, body);

    if (response.status >= 300 && response.status < 400) {
      return {
        success: false,
        statusCode: response.status,
        error: "Redirects are not allowed",
      };
    }

    if (response.status < 200 || response.status >= 300) {
      return {
        success: false,
        statusCode: response.status,
        error: `${response.status} ${response.statusText}`,
      };
    }

    return { success: true, statusCode: response.status };
  } catch (error) {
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
    publicId: string;
    title: string;
    description?: string | null;
    dueDate?: Date | null;
    cover?: WebhookCardCover;
    listPublicId: string;
  },
  context: {
    boardPublicId: string;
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
    id: crypto.randomUUID(),
    event,
    timestamp: new Date().toISOString(),
    data: {
      card: {
        publicId: card.publicId,
        title: card.title,
        description: card.description,
        dueDate: card.dueDate?.toISOString() ?? null,
        ...(card.cover !== undefined && { cover: card.cover }),
        listPublicId: card.listPublicId,
        boardPublicId: context.boardPublicId,
      },
      board: context.boardName
        ? { publicId: context.boardPublicId, name: context.boardName }
        : undefined,
      list: context.listName
        ? { publicId: card.listPublicId, name: context.listName }
        : undefined,
      user: context.user,
      changes: context.changes,
    },
  };
}
