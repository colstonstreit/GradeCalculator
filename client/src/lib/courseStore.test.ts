import { beforeEach, describe, expect, it } from "vitest";
import { CourseNotFoundError, LocalCourseStore, TitleTakenError } from "./courseStore";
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
