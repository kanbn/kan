const FALLBACK = "/boards";

// Redirect target after a client-side sign-in: same-site paths only.
export function getSafeCallbackUrl(callbackUrl: string | null | undefined) {
  if (
    !callbackUrl ||
    !callbackUrl.startsWith("/") ||
    callbackUrl.startsWith("//")
  ) {
    return FALLBACK;
  }

  try {
    const url = new URL(callbackUrl, "http://localhost");
    if (url.origin !== "http://localhost") return FALLBACK;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return FALLBACK;
  }
}
