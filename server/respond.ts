import type { Response } from "express";

/** Answers with an error. The message is meant for the user: the client shows it as is. */
export function sendError(res: Response, status: number, error: string) {
  res.status(status).json({ error });
}

/** Answers a request that worked but has no data to send back. */
export function sendMessage(res: Response, message: string, status = 200) {
  res.status(status).json({ message });
}
