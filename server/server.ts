// Bring in environment variables (must come before anything that reads them)
import "./env";

import path from "path";
import express from "express";
import cookieParser from "cookie-parser";

import * as auth from "./routes/auth";
import * as user from "./routes/user";
import * as course from "./routes/courses";
import dbo from "./db/conn";
import { findSession, setUpSessions } from "./sessions";

const app = express();

// Allow sending JSON, reading request body
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Read Cookies
app.use(cookieParser());

// Work out who is logged in (only API requests need to know)
app.use("/api", async (req, _res, next) => {
  const token: unknown = req.cookies?.[auth.AUTH_COOKIE];
  if (typeof token === "string") {
    const sessionUser = await findSession(token);
    if (sessionUser) {
      req.user = sessionUser;
      req.authToken = token;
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

// Default to React App for other routing
app.use(express.static("../client/build"));
app.get("/{*splat}", (req, res) => res.sendFile(path.resolve("..", "client", "build", "index.html")));

// Connect to the database before accepting requests, so no request finds it missing
async function start() {
  await dbo.connectToServer();
  await Promise.all([setUpSessions(), auth.setUpUsers()]);
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`Server is running on port: ${port}`));
}

start().catch((err) => {
  console.error("Couldn't start the server:", err);
  process.exit(1);
});
