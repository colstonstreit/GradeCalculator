import path from "path";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";

import * as auth from "./routes/auth";
import * as user from "./routes/user";
import * as course from "./routes/courses";
import { findSession } from "./sessions";
import { sendError } from "./respond";
import { clientErrorStatus } from "./errors";
import { CLIENT_BUILD_DIR } from "./paths";

interface AppOptions {
  /** Print each API request (default true). Tests turn it off. */
  logRequests?: boolean;
}

/**
 * The whole web app: the /api routes and the React build. It doesn't connect to the database or listen
 * on a port (server.ts does both), so tests can make one and send it requests.
 */
export function createApp({ logRequests = true }: AppOptions = {}): Express {
  const app = express();

  // Behind a reverse proxy or load balancer, every request arrives from the proxy's address, so login limits
  // would lump all users together. TRUST_PROXY tells Express to take the client's address from
  // X-Forwarded-For instead: set it to the number of proxies in front (usually 1). Leave it unset when
  // nothing is in front, or anyone could pick their own address by sending that header.
  const trustProxy = process.env.TRUST_PROXY;
  if (trustProxy) app.set("trust proxy", /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);

  // Read JSON request bodies (the API takes no other kind)
  app.use(express.json());

  // Read Cookies
  app.use(cookieParser());

  // Work out who is logged in (only API requests need to know)
  app.use("/api", async (req, res, next) => {
    const token = (req.cookies as Record<string, unknown>)[auth.AUTH_COOKIE];
    if (typeof token === "string") {
      // This also keeps the session going. The client only sends requests when the site is being used, never on a
      // timer, so a tab left open doesn't keep a session alive.
      const session = await findSession(token);
      if (session) {
        req.user = session.user;
        req.authToken = token;
        if (session.renewedUntil) auth.setAuthCookie(res, token, session.renewedUntil);
      }
    }
    next();
  });

  // Log API requests. Never log bodies: logins and registrations carry passwords.
  if (logRequests) {
    app.use("/api", (req, _res, next) => {
      console.log(req.method, req.originalUrl);
      next();
    });
  }

  // Use Routers. Every /api route answers in JSON; errors are { error }, with a message to show the user (see respond.ts).
  app.use("/api/auth", auth.createAuthRouter());
  app.use("/api/user", user.router);
  app.use("/api/courses", course.router);
  // Don't let unknown API paths fall through to the React app below
  app.use("/api", (_req, res) => {
    sendError(res, 404, "No such API route.");
  });

  // Anything a route throws (e.g. the database is unreachable) still answers in JSON, as the client expects.
  // Express 5 passes rejected promises from async routes here too. The four parameters mark it as an error handler.
  app.use("/api", (err: unknown, req: Request, res: Response, next: NextFunction) => {
    // Errors from body parsing (e.g. malformed JSON) carry their own 4xx status: the client's fault, not a crash
    const status = clientErrorStatus(err);
    if (status === null) console.error("Error handling", req.method, req.originalUrl, err);
    // The response may already be partly sent; then only Express can end it
    if (res.headersSent) {
      next(err);
      return;
    }
    if (status === null) sendError(res, 500, "Something went wrong on the server.");
    else sendError(res, status, "The request couldn't be read.");
  });

  // Default to React App for other routing
  app.use(express.static(CLIENT_BUILD_DIR));
  app.get("/{*splat}", (_req, res) => res.sendFile(path.join(CLIENT_BUILD_DIR, "index.html")));

  return app;
}
