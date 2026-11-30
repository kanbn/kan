// Sends a product analytics event to PostHog from the server, over its plain
// capture endpoint so the API and auth hooks need no client library.
// Fire-and-forget: analytics must never slow down or fail a request.
// A no-op unless NEXT_PUBLIC_POSTHOG_KEY and NEXT_PUBLIC_POSTHOG_HOST are set.
export function captureServerEvent(
  distinctId: string,
  event: string,
  properties: Record<string, unknown> = {},
) {
  const apiKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  if (!apiKey || !host?.startsWith("http")) return;

  fetch(`${host.replace(/\/$/, "")}/i/v0/e/`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      event,
      distinct_id: distinctId,
      properties: { ...properties, $lib: "kan-server" },
    }),
  }).catch(() => undefined);
}
