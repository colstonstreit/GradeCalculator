import { describe, expect, it, vi } from "vitest";
import { templateCourse, type StoredCourse } from "../../common/course";
import { registered, useTestApp } from "../test/testApp";

const { newClient, db } = useTestApp();

/** A saved course with one graded item, as the client sends it. */
function course(title: string, earned: number | null = 90): StoredCourse {
  const c = templateCourse(title);
  c.root.children = [{ kind: "item", id: 2, name: "HW", weight: 1, isBonus: false, earned, possible: 100 }];
  return c;
}

type Agent = Awaited<ReturnType<typeof registered>>;

const path = (id: string) => `/api/courses/${id}`;

/** Creates a course and returns its id. */
async function create(agent: Agent, title: string): Promise<string> {
  const { body } = await agent.post("/api/courses").send({ title }).expect(201);
  expect(body).toEqual({ id: expect.stringMatching(/^[0-9a-f]{24}$/) });
  return body.id;
}

/** Well formed, but no course has it. */
const UNKNOWN_ID = "0123456789abcdef01234567";

describe("course routes", () => {
  it("need a login", async () => {
    const { agent } = newClient();
    await agent.get("/api/courses").expect(401);
    await agent.post("/api/courses").send({ title: "CS 101" }).expect(401);
    await agent.get(path(UNKNOWN_ID)).expect(401);
    await agent.put(path(UNKNOWN_ID)).send(course("CS 101")).expect(401);
    await agent.delete(path(UNKNOWN_ID)).expect(401);
  });

  it("create, list, get, save and delete a course", async () => {
    const agent = await registered(newClient().agent);
    const id = await create(agent, "  CS 101  ");

    const list = await agent.get("/api/courses").expect(200);
    expect(list.body).toEqual([{ id, ...templateCourse("CS 101") }]); // trimmed, and no _id or userID

    await agent.put(path(id)).send(course("CS 101", 75)).expect(200);
    const saved = await agent.get(path(id)).expect(200);
    expect(saved.body).toEqual({ id, ...course("CS 101", 75) });

    await agent.delete(path(id)).expect(200);
    await agent.get(path(id)).expect(404);
    await agent.delete(path(id)).expect(404);
  });

  it("keep a course's id when it's renamed, whatever id the body has", async () => {
    const agent = await registered(newClient().agent);
    const id = await create(agent, "CS 101");
    await agent
      .put(path(id))
      .send({ ...course("  A#1?/b "), id: UNKNOWN_ID, _id: UNKNOWN_ID })
      .expect(200);
    // The new title is stored trimmed
    expect((await agent.get("/api/courses")).body).toEqual([{ id, ...course("A#1?/b") }]);
    await agent.get(path(UNKNOWN_ID)).expect(404);
  });

  it("answer 404 for ids that are unknown or can't be ids", async () => {
    const agent = await registered(newClient().agent);
    await create(agent, "CS 101");
    // ObjectId would accept any 12 characters, like the last one
    for (const id of [UNKNOWN_ID, "CS%20101", "abc", "twelve-chars"]) {
      await agent.get(path(id)).expect(404);
      await agent.put(path(id)).send(course("CS 101")).expect(404);
      await agent.delete(path(id)).expect(404);
    }
    expect((await agent.get("/api/courses")).body).toHaveLength(1);
  });

  it("refuse bad titles and course data", async () => {
    const agent = await registered(newClient().agent);
    await agent.post("/api/courses").send({ title: "   " }).expect(400);
    await agent
      .post("/api/courses")
      .send({ title: "x".repeat(61) })
      .expect(400);
    const id = await create(agent, "CS 101");

    const bad = course("CS 101") as unknown as { root: { children: { earned: unknown }[] } };
    bad.root.children[0].earned = "ninety";
    await agent.put(path(id)).send(bad).expect(400, { error: "Invalid course data." });
    await agent
      .put(path(id))
      .send({ ...course("CS 101"), version: 1 })
      .expect(400);
    await agent.put(path(id)).send(course("   ")).expect(400);
    // Nothing was stored
    expect((await agent.get(path(id))).body.root.children).toHaveLength(3);
  });

  it("refuse a course that uses a name twice", async () => {
    const agent = await registered(newClient().agent);
    const id = await create(agent, "CS 101");
    const repeated = course("CS 101");
    repeated.root.children.push({ ...repeated.root.children[0], id: 3 });
    const { body } = await agent.put(path(id)).send(repeated).expect(400);
    expect(body).toEqual({ error: 'The name "HW" is used more than once.' });
  });

  it("keep titles unique per user, also when renaming", async () => {
    const agent = await registered(newClient().agent);
    const physics = await create(agent, "Physics");
    await agent.post("/api/courses").send({ title: "Physics" }).expect(409);
    const chemistry = await create(agent, "Chemistry");
    await agent.put(path(chemistry)).send(course("Physics")).expect(409);
    // Saving under its own title isn't a clash
    await agent.put(path(physics)).send(course("Physics")).expect(200);
  });

  it("keep titles unique even when requests arrive at once", async () => {
    const agent = await registered(newClient().agent);
    const results = await Promise.all(Array.from({ length: 10 }, () => agent.post("/api/courses").send({ title: "Race" })));
    expect(results.map((r) => r.status).sort()).toEqual([201, ...Array(9).fill(409)]);
    expect(await db().collection("Courses").countDocuments({ title: "Race" })).toBe(1);
  });

  it("keep each user's courses to themselves", async () => {
    const { app } = newClient();
    const alice = await registered(newClient(app).agent, "alice");
    const bob = await registered(newClient(app).agent, "bob");
    const alices = await create(alice, "Physics");
    // Bob may use the same title, and can't see, change or delete Alice's even with its id
    await create(bob, "Physics");
    await bob.get(path(alices)).expect(404);
    await bob.put(path(alices)).send(course("Physics", 10)).expect(404);
    await bob.delete(path(alices)).expect(404);
    expect((await bob.get("/api/courses")).body).toHaveLength(1);
    expect((await alice.get(path(alices)).expect(200)).body).toEqual({ id: alices, ...templateCourse("Physics") });
  });
});

describe("the API as a whole", () => {
  it("answers unknown routes and malformed JSON with JSON errors", async () => {
    const { agent } = newClient();
    await agent.get("/api/nothing/here").expect(404, { error: "No such API route." });
    await agent
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{bad json")
      .expect(400, { error: "The request couldn't be read." });
  });

  it("answers a database failure with a JSON 500", async () => {
    const agent = await registered(newClient().agent);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const collection = vi.spyOn(db(), "collection").mockImplementation(() => {
      throw new Error("connection lost");
    });
    try {
      await agent.get("/api/courses").expect(500, { error: "Something went wrong on the server." });
      expect(log).toHaveBeenCalled();
    } finally {
      collection.mockRestore();
      log.mockRestore();
    }
  });
});
