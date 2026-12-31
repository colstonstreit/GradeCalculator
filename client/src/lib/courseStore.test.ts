import { beforeEach, describe, expect, it } from "vitest";
import {
  CourseNotFoundError,
  CourseOutdatedError,
  LocalCourseStore,
  TitleTakenError,
  TrackedCourseStore,
  type CourseStore,
} from "./courseStore";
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

  const savedCourses = () => JSON.parse(storage.getItem("courses") ?? "[]");

  it("starts empty and creates courses from the template", async () => {
    expect(await store.list()).toEqual([]);
    const { id } = await store.create("CS 101");
    const course = await store.get(id);
    expect(course.id).toBe(id);
    expect(course.root.children.map((c) => c.name)).toEqual(["Homework", "Midterm", "Final"]);
    expect(savedCourses()).toMatchObject([{ id, version: 3 }]);
  });

  it("refuses a title that's already taken", async () => {
    await store.create("CS 101");
    await expect(store.create("CS 101")).rejects.toBeInstanceOf(TitleTakenError);
  });

  it("saves edits and renames under the same id", async () => {
    const { id } = await store.create("CS 101");
    await store.update(id, { ...(await store.get(id)), title: "CS 102", target: 75 }, 0);
    expect(await store.list()).toMatchObject([{ id, title: "CS 102", target: 75 }]);
  });

  it("won't rename onto another course", async () => {
    const { id: a } = await store.create("A");
    await store.create("B");
    await expect(store.update(a, { ...(await store.get(a)), title: "B" }, 0)).rejects.toBeInstanceOf(TitleTakenError);
  });

  it("refuses a save based on a version another tab has replaced", async () => {
    const otherTab = new LocalCourseStore(storage);
    const { id, revision } = await store.create("CS 101");
    const course = await store.get(id);
    expect(await otherTab.update(id, { ...course, target: 70 }, revision)).toBe(1);

    const refused = await store.update(id, { ...course, target: 80 }, revision).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(CourseOutdatedError);
    expect((refused as CourseOutdatedError).latest).toMatchObject({ id, revision: 1, target: 70 });
    expect(await store.get(id)).toMatchObject({ target: 70 });
    expect(await store.update(id, { ...course, target: 80 }, 1)).toBe(2);
  });

  it("deletes courses", async () => {
    const { id: a } = await store.create("A");
    await store.create("B");
    await store.remove(a);
    expect((await store.list()).map((c) => c.title)).toEqual(["B"]);
    await expect(store.remove(a)).rejects.toBeInstanceOf(CourseNotFoundError);
    await expect(store.get(a)).rejects.toBeInstanceOf(CourseNotFoundError);
  });

  it("gives courses without an id, or with a repeated one, an id that lasts", async () => {
    storage.setItem("courses", JSON.stringify([{ ...fx.nested, id: "a" }, { ...fx.bonus, id: "a" }, fx.capped]));
    const ids = (await store.list()).map((c) => c.id);
    expect(ids[0]).toBe("a");
    expect(new Set(ids).size).toBe(3);
    expect((await store.list()).map((c) => c.id)).toEqual(ids);
    expect((await store.get(ids[2])).title).toBe(fx.capped.title);
    // Only the id was added
    expect(savedCourses()[2]).toEqual({ ...fx.capped, id: ids[2] });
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
    const inner: CourseStore = {
      list: async () => [],
      get: async (id) => ({ ...newCourse("CS 101"), id, revision: 0 }),
      create: () => write().then(() => ({ id: "new-id", revision: 0 })),
      update: () => write().then(() => 1),
      remove: write,
    };
    return { store: new TrackedCourseStore(inner), finish };
  }
  const isDone = async (promise: Promise<void>) => {
    let done = false;
    void promise.then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 0));
    return done;
  };

  it("settles at once when nothing is being written", async () => {
    expect(await isDone(controlledStore().store.settled())).toBe(true);
  });

  it("waits for every write in progress, including ones that fail", async () => {
    const { store, finish } = controlledStore();
    const update = store.update("a", newCourse("CS 101"), 0);
    const remove = store.remove("b").catch((error: unknown) => (error as Error).message);
    const settled = store.settled();

    finish[0]();
    expect(await isDone(settled)).toBe(false);
    finish[1](new Error("offline"));
    expect(await isDone(settled)).toBe(true);

    // Callers still see each write's own result
    await expect(update).resolves.toBe(1);
    expect(await remove).toBe("offline");
  });

  it("doesn't wait for writes started after settled() was called", async () => {
    const { store, finish } = controlledStore();
    const settled = store.settled();
    const created = store.create("New");
    expect(await isDone(settled)).toBe(true);
    finish[0]();
    expect(await created).toEqual({ id: "new-id", revision: 0 });
  });
});
