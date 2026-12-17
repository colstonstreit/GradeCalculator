import express, { type CookieOptions, type Response } from "express";
import { MongoServerError } from "mongodb";
import dbo from "../db/conn";
import { SESSION_MS, createSession, deleteSession, type AuthUser } from "../sessions";
import { hashPassword, verifyPassword } from "../util";
import { passwordProblem, readCredentials, usernameProblem } from "../validation";

const authRouter = express.Router();

interface UserDoc {
  username: string;
  /** From hashPassword in util.ts. Missing on accounts made before passwords were hashed with scrypt; those can't log in. */
  passwordHash?: string;
}

const users = () => dbo.getDb().collection<UserDoc>("Users");

/** Run once at startup: makes usernames unique, even when two people register at the same moment. */
export async function setUpUsers(): Promise<void> {
  await users().createIndex({ username: 1 }, { unique: true });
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

async function logIn(res: Response, user: AuthUser) {
  const token = await createSession(user);
  res.cookie(AUTH_COOKIE, token, { ...cookieOptions, maxAge: SESSION_MS });
}

// Create new Account
authRouter.post("/register", async (req, res) => {
  const credentials = readCredentials(req.body);
  if (!credentials) {
    res.status(400).send("Enter a username and password.");
    return;
  }
  const { username, password } = credentials;
  const problem = usernameProblem(username) ?? passwordProblem(password);
  if (problem) {
    res.status(400).send(problem);
    return;
  }

  try {
    const { insertedId } = await users().insertOne({ username, passwordHash: await hashPassword(password) });
    await logIn(res, { username, id: insertedId.toJSON() });
    res.send("Registered successfully!");
  } catch (err) {
    // 11000 is MongoDB's duplicate key error: the unique index on username
    if (err instanceof MongoServerError && err.code === 11000) {
      res.status(400).send("Username already exists!");
      return;
    }
    throw err;
  }
});

// Log into Account
authRouter.post("/login", async (req, res) => {
  const credentials = readCredentials(req.body);
  const user = credentials ? await users().findOne({ username: credentials.username }) : null;
  // The same answer whether the username or the password is wrong, so it doesn't reveal which usernames exist
  if (!credentials || !user?.passwordHash || !(await verifyPassword(credentials.password, user.passwordHash))) {
    res.status(400).send("Invalid username or password.");
    return;
  }
  await logIn(res, { username: user.username, id: user._id.toJSON() });
  res.send("Logged in successfully!");
});

// Log out
authRouter.post("/logout", async (req, res) => {
  if (req.authToken) await deleteSession(req.authToken);
  res.clearCookie(AUTH_COOKIE, cookieOptions);
  res.status(200).send();
});

export const router = authRouter;
