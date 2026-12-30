import { getDb } from "./db/conn";
import { generateAuthToken, hashToken } from "./crypto";

/** The logged-in user, as attached to each API request. */
export interface AuthUser {
  username: string;
  /** The user's MongoDB _id, as a string. Courses store it as `userID`. */
  id: string;
}

interface SessionDoc {
  tokenHash: string;
  userID: string;
  username: string;
  /** When the user logged in. Missing on sessions from before sessions were renewed (see `startOf`). */
  createdAt?: Date;
  expiresAt: Date;
}

/**
 * A session ends after an hour without use, and 30 days after logging in however much it's used.
 * Using the site pushes the end back to an hour from then, up to that limit.
 */
export const IDLE_MS = 60 * 60 * 1000;
export const MAX_MS = 30 * 24 * 60 * 60 * 1000;

/** When a session started at `createdAt` should end if it's used at `now`. */
export function nextExpiry(now: number, createdAt: number): number {
  return Math.min(now + IDLE_MS, createdAt + MAX_MS);
}

/**
 * Whether a session used at `now` should have its end pushed back. Only once less than half the
 * idle time is left, so most requests don't write to the database or send a new cookie.
 */
export function shouldRenew(now: number, createdAt: number, expiresAt: number): boolean {
  return expiresAt - now < IDLE_MS / 2 && nextExpiry(now, createdAt) > expiresAt;
}

const sessions = () => getDb().collection<SessionDoc>("Sessions");

/** Sessions saved before `createdAt` existed only lasted an hour, so they started an hour before they expire. */
const startOf = (session: SessionDoc) => session.createdAt ?? new Date(session.expiresAt.getTime() - IDLE_MS);

/** Run once at startup: lets sessions be found by token quickly, and has MongoDB delete them once they expire. */
export async function setUpSessions(): Promise<void> {
  await sessions().createIndex({ tokenHash: 1 }, { unique: true });
  await sessions().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

/** Starts a session. Only a hash of the token is stored; the token itself goes in the cookie. */
export async function createSession(user: AuthUser): Promise<{ token: string; expiresAt: Date }> {
  const token = generateAuthToken();
  const now = Date.now();
  const expiresAt = new Date(nextExpiry(now, now));
  await sessions().insertOne({
    tokenHash: hashToken(token),
    userID: user.id,
    username: user.username,
    createdAt: new Date(now),
    expiresAt,
  });
  return { token, expiresAt };
}

export interface FoundSession {
  user: AuthUser;
  /** The session's new end if this request renewed it (so the cookie should be sent again), else null. */
  renewedUntil: Date | null;
}

/**
 * The session a token belongs to, or null if it's unknown or expired.
 * With `renew`, counts this request as activity (see `shouldRenew`).
 */
export async function findSession(token: string, { renew }: { renew: boolean }): Promise<FoundSession | null> {
  const tokenHash = hashToken(token);
  const now = Date.now();
  // MongoDB only clears out expired sessions about once a minute, so check the time as well
  const session = await sessions().findOne({ tokenHash, expiresAt: { $gt: new Date(now) } });
  if (!session) return null;

  const user = { username: session.username, id: session.userID };
  const createdAt = startOf(session);
  if (!renew || !shouldRenew(now, createdAt.getTime(), session.expiresAt.getTime())) return { user, renewedUntil: null };

  const expiresAt = new Date(nextExpiry(now, createdAt.getTime()));
  await sessions().updateOne({ tokenHash }, { $set: { createdAt, expiresAt } });
  return { user, renewedUntil: expiresAt };
}

export async function deleteSession(token: string): Promise<void> {
  await sessions().deleteOne({ tokenHash: hashToken(token) });
}
