import type { Response } from "express";

/**
 * Answers with an error. The message is meant for the user: the client shows it as is.
 * `extra` adds fields for the client's code, such as a `code` that tells apart errors with the same status.
 */
export function sendError(res: Response, status: number, error: string, extra: Record<string, unknown> = {}) {
  res.status(status).json({ ...extra, error });
}

/** Answers a request that worked but has no data to send back. */
export function sendMessage(res: Response, message: string, status = 200) {
  res.status(status).json({ message });
}
