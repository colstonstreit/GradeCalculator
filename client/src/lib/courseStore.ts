/**
 * Where courses are saved: in this browser's localStorage when logged out, on the server when logged in.
 * Both stores have the same methods, so the rest of the app doesn't care which one it has
 * (see `store` in context/CoursesContext.tsx). Either way, courses are read through normalizeCourse and
 * written through serializeCourse.
 */
import { api, ApiError } from "./api";
import { newCourse, normalizeCourse, serializeCourse } from "./courseFormat";
import type { Course, CourseContent } from "../types";

export interface CourseStore {
  list(): Promise<Course[]>;
  /** Throws CourseNotFoundError (or an ApiError) if there's no course with this id. */
  get(id: string): Promise<Course>;
  /** Adds a new course from the template and resolves with its id. Throws TitleTakenError if the title is in use. */
  create(title: string): Promise<string>;
  /** Replaces everything in a course but its id. Throws TitleTakenError if another course has the title. */
  update(id: string, course: CourseContent): Promise<void>;
  remove(id: string): Promise<void>;
}

export class TitleTakenError extends Error {
  constructor() {
    super("You already have a course with this name.");
    this.name = "TitleTakenError";
  }
}

export class CourseNotFoundError extends Error {
  constructor() {
    super("That course doesn't exist.");
    this.name = "CourseNotFoundError";
  }
}

// ---- Logged out: localStorage ----

const STORAGE_KEY = "courses";

/** A random id. (crypto.randomUUID would do, but browsers only offer it on HTTPS pages and localhost.) */
function newCourseId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/* eslint-disable @typescript-eslint/require-await -- being async turns anything thrown into a rejection, as with the server */
export class LocalCourseStore implements CourseStore {
  /** `storage` is only swapped out in tests. */
  constructor(private readonly storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {}

  async list(): Promise<Course[]> {
    return this.read();
  }

  async get(id: string): Promise<Course> {
    const courses = this.read();
    return courses[this.indexOf(courses, id)];
  }

  async create(title: string): Promise<string> {
    const courses = this.read();
    if (courses.some((course) => course.title === title)) throw new TitleTakenError();
    const id = newCourseId();
    this.write([...courses, { ...newCourse(title), id }]);
    return id;
  }

  async update(id: string, course: CourseContent): Promise<void> {
    const courses = this.read();
    const index = this.indexOf(courses, id);
    if (courses.some((c) => c.id !== id && c.title === course.title)) throw new TitleTakenError();
    this.write(courses.with(index, { ...course, id }));
  }

  async remove(id: string): Promise<void> {
    const courses = this.read();
    const index = this.indexOf(courses, id);
    this.write(courses.toSpliced(index, 1));
  }

  private read(): Course[] {
    const saved: unknown = JSON.parse(this.storage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(saved)) return [];

    // Courses saved before they had ids get one now. It's stored right away, so the next read finds the same one.
    const ids = new Set<string>();
    let changed = false as boolean; // TypeScript doesn't see the callback below set it
    const withIds = saved.map((raw: unknown) => {
      const course = normalizeCourse(raw);
      const savedId = (raw as { id?: unknown }).id;
      const id = typeof savedId === "string" && savedId && !ids.has(savedId) ? savedId : newCourseId();
      ids.add(id);
      if (id !== savedId) changed = true;
      return { raw: { ...(raw as object), id }, course: { ...course, id } };
    });
    if (changed) this.storage.setItem(STORAGE_KEY, JSON.stringify(withIds.map(({ raw }) => raw)));
    return withIds.map(({ course }) => course);
  }

  private write(courses: Course[]) {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(courses.map((course) => ({ id: course.id, ...serializeCourse(course) }))));
  }

  private indexOf(courses: Course[], id: string): number {
    const index = courses.findIndex((course) => course.id === id);
    if (index < 0) throw new CourseNotFoundError();
    return index;
  }
}

/* eslint-enable @typescript-eslint/require-await */

// ---- Logged in: the server ----

const coursePath = (id: string) => `/api/courses/${encodeURIComponent(id)}`;

/** The id in one of the server's answers. */
function idFrom(data: unknown): string {
  const id = typeof data === "object" && data !== null && "id" in data ? data.id : undefined;
  if (typeof id !== "string") throw new Error("The server sent a course without an id.");
  return id;
}

const fromServer = (data: unknown): Course => ({ ...normalizeCourse(data), id: idFrom(data) });

export class RemoteCourseStore implements CourseStore {
  async list(): Promise<Course[]> {
    const data = await api("GET", "/api/courses");
    if (!Array.isArray(data)) throw new Error("The server sent something that isn't a list of courses.");
    return data.map(fromServer);
  }

  async get(id: string): Promise<Course> {
    return fromServer(await api("GET", coursePath(id)));
  }

  async create(title: string): Promise<string> {
    return idFrom(await titleChecked(api("POST", "/api/courses", { title })));
  }

  async update(id: string, course: CourseContent): Promise<void> {
    await titleChecked(api("PUT", coursePath(id), serializeCourse(course)));
  }

  async remove(id: string): Promise<void> {
    await api("DELETE", coursePath(id));
  }
}

/** The server answers 409 Conflict when a title is already in use. */
async function titleChecked<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) throw new TitleTakenError();
    throw error;
  }
}

// ---- Knowing when saves have finished ----

/**
 * Wraps a store and keeps track of its writes in progress, so something that ends the session
 * (logging out) can wait for the last save to reach the server first.
 */
export class TrackedCourseStore implements CourseStore {
  private readonly pending = new Set<Promise<unknown>>();

  constructor(private readonly inner: CourseStore) {}

  list(): Promise<Course[]> {
    return this.inner.list();
  }

  get(id: string): Promise<Course> {
    return this.inner.get(id);
  }

  create(title: string): Promise<string> {
    return this.track(this.inner.create(title));
  }

  update(id: string, course: CourseContent): Promise<void> {
    return this.track(this.inner.update(id, course));
  }

  remove(id: string): Promise<void> {
    return this.track(this.inner.remove(id));
  }

  /** Resolves once every write started so far has finished, whether or not it succeeded. */
  async settled(): Promise<void> {
    await Promise.allSettled([...this.pending]);
  }

  private track<T>(write: Promise<T>): Promise<T> {
    this.pending.add(write);
    // The caller handles failures; this only notes when the write is over
    write.then(
      () => this.pending.delete(write),
      () => this.pending.delete(write)
    );
    return write;
  }
}
