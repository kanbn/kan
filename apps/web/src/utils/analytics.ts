import posthog from "posthog-js";

// No-op when PostHog isn't configured (most self-hosted installs).
export function track(event: string, properties?: Record<string, unknown>) {
  if (posthog.__loaded) posthog.capture(event, properties);
}
