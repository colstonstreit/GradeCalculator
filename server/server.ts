// Bring in environment variables (must come before anything that reads them)
import "./env";

import path from "path";
import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";

import * as auth from "./routes/auth";
import * as user from "./routes/user";
import * as course from "./routes/courses";
import dbo from "./db/conn";
import { findSession, setUpSessions } from "./sessions";
import { clientErrorStatus } from "./errors";
import { CLIENT_BUILD_DIR } from "./paths";

const app = express();

// Behind a reverse proxy or load balancer, every request arrives from the proxy's address, so login limits
// would lump all users together. TRUST_PROXY tells Express to take the client's address from
// X-Forwarded-For instead: set it to the number of proxies in front (usually 1). Leave it unset when
// nothing is in front, or anyone could pick their own address by sending that header.
const trustProxy = process.env.TRUST_PROXY;
if (trustProxy) app.set("trust proxy", /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);

// Allow sending JSON, reading request body
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Read Cookies
app.use(cookieParser());

// Work out who is logged in (only API requests need to know)
app.use("/api", async (req, res, next) => {
  const token: unknown = req.cookies?.[auth.AUTH_COOKIE];
  if (typeof token === "string") {
    // Using the site keeps the session going, but the page's background check every 15 seconds
    // doesn't count, or an open tab would keep a session alive for the full 30 days
    const renew = !(req.method === "GET" && req.path === "/user/loginStatus");
    const session = await findSession(token, { renew });
    if (session) {
      req.user = session.user;
      req.authToken = token;
      if (session.renewedUntil) auth.setAuthCookie(res, token, session.renewedUntil);
    }
  }
  next();
});

// Log API requests. Never log bodies: logins and registrations carry passwords.
app.use("/api", (req, _res, next) => {
  console.log(req.method, req.originalUrl);
  next();
});

// Use Routers. Every /api route answers in JSON; errors are a JSON string to show the user.
app.use("/api/auth", auth.router);
app.use("/api/user", user.router);
app.use("/api/courses", course.router);
// Don't let unknown API paths fall through to the React app below
app.use("/api", (_req, res) => {
  res.status(404).json("No such API route.");
});

// Anything a route throws (e.g. the database is unreachable) still answers in JSON, as the client expects.
// Express 5 passes rejected promises from async routes here too. The four parameters mark it as an error handler.
app.use("/api", (err: unknown, req: Request, res: Response, next: NextFunction) => {
  // Errors from body parsing (e.g. malformed JSON) carry their own 4xx status: the client's fault, not a crash
  const status = clientErrorStatus(err);
  if (status === null) console.error("Error handling", req.method, req.originalUrl, err);
  // The response may already be partly sent; then only Express can end it
  if (res.headersSent) return next(err);
  res.status(status ?? 500).json(status === null ? "Something went wrong on the server." : "The request couldn't be read.");
});

// Default to React App for other routing
app.use(express.static(CLIENT_BUILD_DIR));
app.get("/{*splat}", (req, res) => res.sendFile(path.join(CLIENT_BUILD_DIR, "index.html")));

// Connect to the database before accepting requests, so no request finds it missing
async function start() {
  await dbo.connectToServer();
  await Promise.all([setUpSessions(), auth.setUpUsers(), course.setUpCourses()]);
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`Server is running on port: ${port}`));
}

start().catch((err) => {
  console.error("Couldn't start the server:", err);
  process.exit(1);
});
