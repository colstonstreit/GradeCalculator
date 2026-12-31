/** What to do after a save fails (used by hooks/useAutosave.ts). */
import { ApiError, isUnauthorized } from "./api";
import { CourseNotFoundError, CourseOutdatedError, TitleTakenError } from "./courseStore";

/**
 * - "retry": it may work later (e.g. offline, or the server is restarting), so keep trying
 * - "session": the session expired, so wait until the user logs in again
 * - "conflict": the course was changed or deleted somewhere else, so ask the user what to keep
 * - "stuck": the same save would fail again (e.g. the title is taken), so wait for the next edit
 */
export type SaveFailure = "retry" | "session" | "conflict" | "stuck";

export function saveFailure(error: unknown): SaveFailure {
  if (isUnauthorized(error)) return "session";
  if (error instanceof CourseOutdatedError || error instanceof CourseNotFoundError) return "conflict";
  if (error instanceof TitleTakenError) return "stuck";
  if (error instanceof ApiError) return error.status === 0 || error.status === 429 || error.status >= 500 ? "retry" : "stuck";
  return "retry";
}

const FIRST_DELAY_MS = 2000;
const MAX_DELAY_MS = 60_000;

/** How long to wait before trying again after `failures` failed saves in a row: 2 s, 4 s, 8 s and so on, up to a minute. */
export function retryDelay(failures: number): number {
  return Math.min(FIRST_DELAY_MS * 2 ** (failures - 1), MAX_DELAY_MS);
}
