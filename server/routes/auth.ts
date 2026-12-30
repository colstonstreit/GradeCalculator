import express, { type CookieOptions, type Response } from "express";
import { getDb, isDuplicateKeyError } from "../db/conn";
import { createSession, deleteSession, type AuthUser } from "../sessions";
import { sendError, sendMessage } from "../respond";
import { RateLimiter } from "../rateLimit";
import { hashPassword, verifyPassword } from "../crypto";
import { passwordProblem, readCredentials, usernameProblem } from "../validation";

interface UserDoc {
  username: string;
  /** From hashPassword in crypto.ts. Missing on accounts made before passwords were hashed with scrypt; those can't log in. */
  passwordHash?: string;
}

const users = () => getDb().collection<UserDoc>("Users");

/** Run once at startup: makes usernames unique, even when two people register at the same moment. */
export async function setUpUsers(): Promise<void> {
  await users().createIndex({ username: 1 }, { unique: true }, undefined);
}

export const AUTH_COOKIE = "AuthToken";

const cookieOptions: CookieOptions = {
  // Page scripts can't read the cookie, so injected script can't steal the login
  httpOnly: true,
  // Not sent on requests started by other sites (e.g. a form posting to /api/courses)
  sameSite: "lax",
  // Only sent over HTTPS. Off in development, where the server runs on plain http://localhost
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

/** Sends the session cookie, set to expire with the session. Also used when a session is renewed (app.ts). */
export function setAuthCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(AUTH_COOKIE, token, { ...cookieOptions, expires: expiresAt });
}

async function logIn(res: Response, user: AuthUser) {
  const { token, expiresAt } = await createSession(user);
  setAuthCookie(res, token, expiresAt);
}

const MINUTE = 60 * 1000;

/** Answers 429 if any of `keys` is blocked, and says whether it did. */
function refuseIfLimited(res: Response, limiter: RateLimiter, keys: string[]): boolean {
  const waitMs = Math.max(...keys.map((key) => limiter.blockedFor(key)));
  if (waitMs <= 0) return false;
  res.set("Retry-After", String(Math.ceil(waitMs / 1000)));
  sendError(res, 429, "Too many attempts. Try again in a few minutes.");
  return true;
}

/**
 * The /api/auth routes. A factory rather than a single router so each app gets its own login limits:
 * the server makes one, and each test makes a fresh one.
 */
export function createAuthRouter() {
  const authRouter = express.Router();

  /**
   * Wrong passwords: 10 per 15 minutes from one IP address, and 10 per 15 minutes for one username from
   * anywhere (so guessing from many addresses doesn't help). The username limit also means someone could
   * keep a user locked out by failing on purpose; a short window keeps that from lasting.
   */
  const failedLogins = new RateLimiter(10, 15 * MINUTE);
  /** Accounts made from one IP address: 10 an hour. Each attempt costs a deliberately slow password hash. */
  const registrations = new RateLimiter(10, 60 * MINUTE);

  // Create new Account
  authRouter.post("/register", async (req, res) => {
    const credentials = readCredentials(req.body);
    if (!credentials) {
      sendError(res, 400, "Enter a username and password.");
      return;
    }
    const { username, password } = credentials;
    const problem = usernameProblem(username) ?? passwordProblem(password);
    if (problem) {
      sendError(res, 400, problem);
      return;
    }
    const ipKey = `ip:${req.ip}`;
    if (refuseIfLimited(res, registrations, [ipKey])) return;
    registrations.record(ipKey);

    try {
      const { insertedId } = await users().insertOne({ username, passwordHash: await hashPassword(password) });
      await logIn(res, { username, id: insertedId.toJSON() });
      sendMessage(res, "Registered.", 201);
    } catch (err) {
      // The unique index on username (see setUpUsers)
      if (isDuplicateKeyError(err)) {
        sendError(res, 409, "That username is taken.");
        return;
      }
      throw err;
    }
  });

  // Log into Account
  authRouter.post("/login", async (req, res) => {
    const credentials = readCredentials(req.body);
    if (!credentials) {
      sendError(res, 400, "Enter a username and password.");
      return;
    }
    const keys = [`ip:${req.ip}`, `user:${credentials.username}`];
    if (refuseIfLimited(res, failedLogins, keys)) return;

    const user = await users().findOne({ username: credentials.username });
    // The same answer whether the username or the password is wrong, so it doesn't reveal which usernames exist
    if (!user?.passwordHash || !(await verifyPassword(credentials.password, user.passwordHash))) {
      for (const key of keys) failedLogins.record(key);
      sendError(res, 401, "Invalid username or password.");
      return;
    }
    // The right password ends that username's lockout; the address's count stays
    failedLogins.clear(`user:${credentials.username}`);
    await logIn(res, { username: user.username, id: user._id.toJSON() });
    sendMessage(res, "Logged in.");
  });

  // Log out
  authRouter.post("/logout", async (req, res) => {
    if (req.authToken) await deleteSession(req.authToken);
    res.clearCookie(AUTH_COOKIE, cookieOptions);
    sendMessage(res, "Logged out.");
  });

  return authRouter;
}
