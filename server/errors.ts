/**
 * The 4xx status of an error caused by a bad request, or null for anything else (a server-side failure).
 * Express's body parsers throw errors with `status` (or `statusCode`) set, e.g. 400 for malformed JSON
 * or 413 for a body that's too large.
 */
export function clientErrorStatus(err: unknown): number | null {
  if (typeof err !== "object" || err === null) return null;
  const status = "status" in err ? err.status : "statusCode" in err ? err.statusCode : undefined;
  return typeof status === "number" && status >= 400 && status < 500 ? status : null;
}
