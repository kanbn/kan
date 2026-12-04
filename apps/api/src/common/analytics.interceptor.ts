import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from "@nestjs/common";
import type { Observable } from "rxjs";
import { Injectable } from "@nestjs/common";
import { tap } from "rxjs";

import { captureServerEvent } from "@kan/shared/analytics";

import type { User } from "./interfaces/user.interface.js";

interface McpBody {
  method?: string;
  params?: { name?: string };
}

// Names a successful signed-in write after its handler: CardController.create
// becomes "card.create", and an MCP tool call becomes "mcp.create_card".
export function eventName(
  controller: string,
  handler: string,
  body: unknown,
): string | null {
  if (controller === "McpHttpController") {
    const { method, params } = (body ?? {}) as McpBody;
    if (method === "tools/call" && params?.name) return `mcp.${params.name}`;
    return method === "initialize" ? "mcp.connect" : null;
  }
  const resource = controller.replace(/Controller$/, "");
  return `${resource.charAt(0).toLowerCase()}${resource.slice(1)}.${handler}`;
}

export function requestSource(path: string, headers: Record<string, unknown>) {
  if (path.startsWith("/api/v1/mcp")) return "mcp";
  if (headers["x-api-key"] || headers.authorization) return "api";
  return "web";
}

// Records every successful write (and MCP call) as a PostHog event, so
// product usage is visible whether it came from the web app, an API key or
// an agent. Reads are skipped: they are mostly polling and page loads, which
// the web app's own pageviews already cover.
@Injectable()
export class AnalyticsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<{
      method: string;
      originalUrl: string;
      headers: Record<string, unknown>;
      body: unknown;
      user?: User;
    }>();
    if (context.getType() !== "http" || req.method === "GET")
      return next.handle();

    return next.handle().pipe(
      tap(() => {
        if (!req.user) return;
        const event = eventName(
          context.getClass().name,
          context.getHandler().name,
          req.body,
        );
        if (!event) return;
        captureServerEvent(req.user.id, event, {
          source: requestSource(req.originalUrl, req.headers),
        });
      }),
    );
  }
}
