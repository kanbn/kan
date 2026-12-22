/**
 * customFetch (packages/api-client/src/mutator/custom-fetch.ts) throws
 * `Object.assign(new Error(message), { status, data })` on non-2xx
 * responses, where `status` is the response's HTTP status.
 */
export function getApiErrorStatus(error: unknown): number | undefined {
  if (error instanceof Error && "status" in error) {
    return (error as Error & { status?: number }).status;
  }
  return undefined;
}

/**
 * True when a request failed because the service did: a 5xx status, or no
 * status at all (no response). Such an error says nothing about the resource
 * the request asked for.
 */
export function isApiServiceFailure(error: unknown): boolean {
  if (error == null) return false;
  const status = getApiErrorStatus(error);
  return status === undefined || status >= 500;
}

/** The stable `code` every API error body carries, e.g. "seat_limit_reached". */
export function getApiErrorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : undefined;
}

/**
 * The validation message for one request field, from the `errors` (zod
 * issues) a 400 "Validation failed" response carries.
 */
export function getApiFieldError(
  error: unknown,
  field: string,
): string | undefined {
  const issues =
    error instanceof Error && "data" in error
      ? (error as Error & { data?: { errors?: unknown } }).data?.errors
      : undefined;
  if (!Array.isArray(issues)) return undefined;
  const issue = (issues as { path?: unknown[]; message?: string }[]).find(
    (item) => item.path?.[0] === field,
  );
  return issue?.message;
}
