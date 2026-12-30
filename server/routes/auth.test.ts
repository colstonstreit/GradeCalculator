import { describe, expect, it } from "vitest";
import { hashToken } from "../crypto";
import { registered, useTestApp } from "../test/testApp";

const { newClient, db } = useTestApp();

const cookieOf = (res: { headers: Record<string, unknown> }) => ([res.headers["set-cookie"]].flat()[0] as string | undefined) ?? "";
const tokenOf = (res: { headers: Record<string, unknown> }) => /AuthToken=([0-9a-f]+)/.exec(cookieOf(res))?.[1] ?? "";

describe("POST /api/auth/register", () => {
  it("refuses bad usernames and passwords", async () => {
    const { agent } = newClient();
    await agent.post("/api/auth/register").send({ username: "a b", password: "long enough" }).expect(400);
    await agent
      .post("/api/auth/register")
      .send({ username: "alice", password: "short" })
      .expect(400, { error: "Passwords need at least 8 characters." });
    await agent.post("/api/auth/register").send({ username: "alice" }).expect(400, { error: "Enter a username and password." });
    expect(await db().collection("Users").countDocuments()).toBe(0);
  });

  it("creates the account, logs in with an HttpOnly cookie, and stores only hashes", async () => {
    const { agent } = newClient();
    const res = await agent.post("/api/auth/register").send({ username: "alice", password: "correct horse" }).expect(201);
    expect(cookieOf(res)).toMatch(/HttpOnly/);
    expect(cookieOf(res)).toMatch(/SameSite=Lax/);
    await agent.get("/api/user/loginStatus").expect(200, { loggedIn: true });

    const user = await db().collection("Users").findOne({ username: "alice" });
    expect(user?.passwordHash).toMatch(/^scrypt\$/);
    expect(JSON.stringify(user)).not.toContain("correct horse");
    const session = await db().collection("Sessions").findOne({});
    expect(session?.tokenHash).toBe(hashToken(tokenOf(res)));
  });

  it("refuses a taken username", async () => {
    await registered(newClient().agent);
    await newClient().agent.post("/api/auth/register").send({ username: "alice", password: "another one" }).expect(409);
  });

  it("allows 10 accounts an hour from one address", async () => {
    const { app } = newClient();
    for (let i = 1; i <= 10; i++) await registered(newClient(app).agent, `user${i}`);
    const res = await newClient(app).agent.post("/api/auth/register").send({ username: "user11", password: "password 11" }).expect(429);
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
  });
});

describe("POST /api/auth/login", () => {
  it("gives the same answer for a wrong password and an unknown user", async () => {
    await registered(newClient().agent);
    const { agent } = newClient();
    const wrong = await agent.post("/api/auth/login").send({ username: "alice", password: "wrong password" }).expect(401);
    const unknown = await agent.post("/api/auth/login").send({ username: "nobody", password: "whatever" }).expect(401);
    expect(wrong.body).toEqual({ error: "Invalid username or password." });
    expect(unknown.body).toEqual(wrong.body);
    await agent.get("/api/user/loginStatus").expect(200, { loggedIn: false });
  });

  it("logs in with the right password", async () => {
    await registered(newClient().agent);
    const { agent } = newClient();
    await agent.post("/api/auth/login").send({ username: "alice", password: "correct horse" }).expect(200);
    await agent.get("/api/user/loginStatus").expect(200, { loggedIn: true });
  });

  it("blocks a username after 10 wrong passwords, even the right one", async () => {
    const { app } = newClient();
    await registered(newClient(app).agent);
    const { agent } = newClient(app);
    for (let i = 0; i < 10; i++) await agent.post("/api/auth/login").send({ username: "alice", password: "wrong password" }).expect(401);
    await agent.post("/api/auth/login").send({ username: "alice", password: "wrong password" }).expect(429);
    await agent.post("/api/auth/login").send({ username: "alice", password: "correct horse" }).expect(429);
  });
});

describe("a session", () => {
  it("is renewed by any request once it's more than half used", async () => {
    const { agent } = newClient();
    await registered(agent);
    const sessions = db().collection("Sessions");
    expect((await agent.get("/api/user/loginStatus")).headers["set-cookie"]).toBeUndefined();

    const soon = new Date(Date.now() + 10 * 60 * 1000);
    await sessions.updateOne({}, { $set: { expiresAt: soon } });
    const res = await agent.get("/api/user/loginStatus").expect(200, { loggedIn: true });
    expect(cookieOf(res)).toContain("AuthToken=");
    expect((await sessions.findOne({}))?.expiresAt.getTime()).toBeGreaterThan(soon.getTime());
  });

  it("is refused once it has expired", async () => {
    const { agent } = newClient();
    await registered(agent);
    await db()
      .collection("Sessions")
      .updateOne({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await agent.get("/api/courses").expect(401, { error: "You are not logged in." });
  });
});

describe("POST /api/auth/logout", () => {
  it("ends the session, so the old cookie stops working", async () => {
    const { app, agent } = newClient();
    const res = await agent.post("/api/auth/register").send({ username: "alice", password: "correct horse" });
    const oldCookie = `AuthToken=${tokenOf(res)}`;
    await agent.post("/api/auth/logout").expect(200);
    await agent.get("/api/user/loginStatus").expect(200, { loggedIn: false });
    expect(await db().collection("Sessions").countDocuments()).toBe(0);
    // Someone who copied the cookie before logout can't use it
    await newClient(app).agent.get("/api/courses").set("Cookie", oldCookie).expect(401);
  });
});
