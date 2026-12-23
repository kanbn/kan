import type { QueryCacheNotifyEvent } from "@tanstack/react-query";

import { getApiErrorCode } from "./apiError";

/**
 * What a query cache event says about the API service: `true` when it can't
 * be reached, `false` when a request got through, `undefined` when the event
 * says nothing.
 *
 * Only `updated` events count. The cache sends the other events (a query or
 * an observer added, observer options changed) while components render, and
 * a state update at that moment makes React warn.
 */
export function getApiUnavailableChange(
  event: QueryCacheNotifyEvent,
): boolean | undefined {
  if (event.type !== "updated") return undefined;
  if (getApiErrorCode(event.query.state.error) === "api_unavailable")
    return true;
  if (event.query.state.status === "success") return false;
  return undefined;
}
