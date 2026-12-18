import { beforeEach, describe, expect, it } from "vitest";
import { CourseNotFoundError, LocalCourseStore, TitleTakenError, TrackedCourseStore, type CourseStore } from "./courseStore";
import { newCourse } from "./courseFormat";
import * as fx from "./testFixtures";

/** Just enough of localStorage for the store. */
class MemoryStorage {
  private items = new Map<string, string>();
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

describe("LocalCourseStore", () => {
  let storage: MemoryStorage;
  let store: LocalCourseStore;

  beforeEach(() => {
    storage = new MemoryStorage();
    store = new LocalCourseStore(storage);
  });

  it("starts empty and creates courses from the template", async () => {
    expect(await store.list()).toEqual([]);
    await store.create("CS 101");
    const course = await store.get("CS 101");
    expect(course.root.children.map((c) => c.name)).toEqual(["Homework", "Midterm", "Final"]);
    expect(JSON.parse(storage.getItem("courses") ?? "")[0].version).toBe(2);
  });

  it("refuses a title that's already taken", async () => {
    await store.create("CS 101");
    await expect(store.create("CS 101")).rejects.toBeInstanceOf(TitleTakenError);
  });

  it("saves edits and renames", async () => {
    await store.create("CS 101");
    const course = await store.get("CS 101");
    await store.update("CS 101", { ...course, title: "CS 102", target: 75 });

    await expect(store.get("CS 101")).rejects.toBeInstanceOf(CourseNotFoundError);
    expect((await store.get("CS 102")).target).toBe(75);
    expect(await store.list()).toHaveLength(1);
  });

  it("won't rename onto another course", async () => {
    await store.create("A");
    await store.create("B");
    const a = await store.get("A");
    await expect(store.update("A", { ...a, title: "B" })).rejects.toBeInstanceOf(TitleTakenError);
  });

  it("deletes courses", async () => {
    await store.create("A");
    await store.create("B");
    await store.remove("A");
    expect((await store.list()).map((c) => c.title)).toEqual(["B"]);
    await expect(store.remove("A")).rejects.toBeInstanceOf(CourseNotFoundError);
  });

  it("handles titles with characters that mean something in URLs", async () => {
    await store.create("A#1?/b");
    expect((await store.get("A#1?/b")).title).toBe("A#1?/b");
  });

  it("reads courses saved in the old format", async () => {
    storage.setItem("courses", JSON.stringify([fx.dropLowest]));
    const [course] = await store.list();
    expect(course.root.kind).toBe("group");
    expect(course.title).toBe(fx.dropLowest.title);
  });
});

describe("TrackedCourseStore", () => {
  /** A store whose writes finish only when the test says so. */
  function controlledStore() {
    const finish: Array<(error?: Error) => void> = [];
    const write = () => new Promise<void>((resolve, reject) => finish.push((error) => (error ? reject(error) : resolve())));
    const inner: CourseStore = { list: async () => [], get: async () => newCourse("CS 101"), create: write, update: write, remove: write };
    return { store: new TrackedCourseStore(inner), finish };
  }
  const isDone = async (promise: Promise<void>) => {
    let done = false;
    promise.then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 0));
    return done;
  };

  it("settles at once when nothing is being written", async () => {
    expect(await isDone(controlledStore().store.settled())).toBe(true);
  });

  it("waits for every write in progress, including ones that fail", async () => {
    const { store, finish } = controlledStore();
    const update = store.update("CS 101", newCourse("CS 101"));
    const remove = store.remove("Old").catch((error: Error) => error.message);
    const settled = store.settled();

    finish[0]();
    expect(await isDone(settled)).toBe(false);
    finish[1](new Error("offline"));
    expect(await isDone(settled)).toBe(true);

    // Callers still see each write's own result
    await expect(update).resolves.toBeUndefined();
    expect(await remove).toBe("offline");
  });

  it("doesn't wait for writes started after settled() was called", async () => {
    const { store, finish } = controlledStore();
    const settled = store.settled();
    store.create("New");
    expect(await isDone(settled)).toBe(true);
    finish[0]();
  });
});
