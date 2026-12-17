import dbo from "./db/conn";
import { generateAuthToken, hashToken } from "./util";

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
  expiresAt: Date;
}

/** How long a login lasts. */
export const SESSION_MS = 60 * 60 * 1000;

const sessions = () => dbo.getDb().collection<SessionDoc>("Sessions");

/** Run once at startup: lets sessions be found by token quickly, and has MongoDB delete them once they expire. */
export async function setUpSessions(): Promise<void> {
  await sessions().createIndex({ tokenHash: 1 }, { unique: true });
  await sessions().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

/** Starts a session and returns its token for the cookie. Only a hash of the token is stored. */
export async function createSession(user: AuthUser): Promise<string> {
  const token = generateAuthToken();
  await sessions().insertOne({
    tokenHash: hashToken(token),
    userID: user.id,
    username: user.username,
    expiresAt: new Date(Date.now() + SESSION_MS),
  });
  return token;
}

/** The user a token belongs to, or null if it's unknown or expired. */
export async function findSession(token: string): Promise<AuthUser | null> {
  // MongoDB only clears out expired sessions about once a minute, so check the time as well
  const session = await sessions().findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } });
  return session ? { username: session.username, id: session.userID } : null;
}

export async function deleteSession(token: string): Promise<void> {
  await sessions().deleteOne({ tokenHash: hashToken(token) });
}
