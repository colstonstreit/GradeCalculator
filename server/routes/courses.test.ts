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

const path = (title: string) => `/api/courses/${encodeURIComponent(title)}`;

describe("course routes", () => {
  it("need a login", async () => {
    const { agent } = newClient();
    await agent.get("/api/courses").expect(401);
    await agent.post("/api/courses").send({ title: "CS 101" }).expect(401);
    await agent.put(path("CS 101")).send(course("CS 101")).expect(401);
    await agent.delete(path("CS 101")).expect(401);
  });

  it("create, list, get, save and delete a course", async () => {
    const agent = await registered(newClient().agent);
    await agent.post("/api/courses").send({ title: "  CS 101  " }).expect(201);

    const list = await agent.get("/api/courses").expect(200);
    expect(list.body).toEqual([templateCourse("CS 101")]); // trimmed, and no _id or userID

    await agent.put(path("CS 101")).send(course("CS 101", 75)).expect(200);
    const saved = await agent.get(path("CS 101")).expect(200);
    expect(saved.body.root.children[0].earned).toBe(75);

    await agent.delete(path("CS 101")).expect(200);
    await agent.get(path("CS 101")).expect(404);
    await agent.delete(path("CS 101")).expect(404);
  });

  it("handle titles with URL characters", async () => {
    const agent = await registered(newClient().agent);
    await agent.post("/api/courses").send({ title: "A#1?/b" }).expect(201);
    await agent.get(path("A#1?/b")).expect(200);
  });

  it("refuse bad titles and course data", async () => {
    const agent = await registered(newClient().agent);
    await agent.post("/api/courses").send({ title: "   " }).expect(400);
    await agent
      .post("/api/courses")
      .send({ title: "x".repeat(61) })
      .expect(400);
    await agent.post("/api/courses").send({ title: "CS 101" }).expect(201);

    const bad = course("CS 101") as unknown as { root: { children: { earned: unknown }[] } };
    bad.root.children[0].earned = "ninety";
    await agent.put(path("CS 101")).send(bad).expect(400, '"Invalid course data."');
    await agent
      .put(path("CS 101"))
      .send({ ...course("CS 101"), version: 1 })
      .expect(400);
    await agent.put(path("CS 101")).send(course("   ")).expect(400);
    // Nothing was stored
    expect((await agent.get(path("CS 101"))).body.root.children).toHaveLength(3);
  });

  it("refuse a course that uses a name twice", async () => {
    const agent = await registered(newClient().agent);
    await agent.post("/api/courses").send({ title: "CS 101" }).expect(201);
    const repeated = course("CS 101");
    repeated.root.children.push({ ...repeated.root.children[0], id: 3 });
    const { body } = await agent.put(path("CS 101")).send(repeated).expect(400);
    expect(body).toBe('The name "HW" is used more than once.');
  });

  it("store a saved title trimmed", async () => {
    const agent = await registered(newClient().agent);
    await agent.post("/api/courses").send({ title: "CS 101" }).expect(201);
    await agent.put(path("CS 101")).send(course("  CS 102 ")).expect(200);
    await agent.get(path("CS 102")).expect(200);
  });

  it("keep titles unique per user, also when renaming", async () => {
    const agent = await registered(newClient().agent);
    await agent.post("/api/courses").send({ title: "Physics" }).expect(201);
    await agent.post("/api/courses").send({ title: "Physics" }).expect(409);
    await agent.post("/api/courses").send({ title: "Chemistry" }).expect(201);
    await agent.put(path("Chemistry")).send(course("Physics")).expect(409);
    // Saving under its own title isn't a clash
    await agent.put(path("Physics")).send(course("Physics")).expect(200);
    await agent.put(path("Missing")).send(course("Missing")).expect(404);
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
    await alice.post("/api/courses").send({ title: "Physics" }).expect(201);
    // Bob may use the same title, and can't see, change or delete Alice's
    await bob.post("/api/courses").send({ title: "Physics" }).expect(201);
    await bob.put(path("Physics")).send(course("Physics", 10)).expect(200);
    await bob.delete(path("Physics")).expect(200);
    expect((await bob.get("/api/courses")).body).toEqual([]);
    const alices = await alice.get(path("Physics")).expect(200);
    expect(alices.body).toEqual(templateCourse("Physics"));
  });
});

describe("the API as a whole", () => {
  it("answers unknown routes and malformed JSON with JSON errors", async () => {
    const { agent } = newClient();
    await agent.get("/api/nothing/here").expect(404).expect("Content-Type", /json/);
    await agent
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{bad json")
      .expect(400)
      .expect("Content-Type", /json/);
  });

  it("answers a database failure with a JSON 500", async () => {
    const agent = await registered(newClient().agent);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const collection = vi.spyOn(db(), "collection").mockImplementation(() => {
      throw new Error("connection lost");
    });
    try {
      await agent.get("/api/courses").expect(500, '"Something went wrong on the server."');
      expect(log).toHaveBeenCalled();
    } finally {
      collection.mockRestore();
      log.mockRestore();
    }
  });
});
