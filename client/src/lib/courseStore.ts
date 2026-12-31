/**
 * Where courses are saved: in this browser's localStorage when logged out, on the server when logged in.
 * Both stores have the same methods, so the rest of the app doesn't care which one it has
 * (see `store` in context/CoursesContext.tsx). Either way, courses are read through normalizeCourse and
 * written through serializeCourse.
 */
import { api, ApiError, isRecord } from "./api";
import { newCourse, normalizeCourse, serializeCourse } from "./courseFormat";
import type { Course, CourseContent } from "../types";

export interface CreatedCourse {
  id: string;
  revision: number;
}

export interface CourseStore {
  list(): Promise<Course[]>;
  /** Throws CourseNotFoundError if there's no course with this id. */
  get(id: string): Promise<Course>;
  /** Adds a new course from the template and resolves with its id. Throws TitleTakenError if the title is in use. */
  create(title: string): Promise<CreatedCourse>;
  /**
   * Replaces everything in a course but its id, and resolves with its new revision. `baseRevision` is the one the edits
   * were made to. Throws CourseOutdatedError if the course has been saved since then, CourseNotFoundError if it's gone,
   * and TitleTakenError if another course has the title.
   */
  update(id: string, course: CourseContent, baseRevision: number): Promise<number>;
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

/** The course was saved in another tab or on another device since the version being edited was loaded. */
export class CourseOutdatedError extends Error {
  constructor(readonly latest: Course) {
    super("This course was changed in another tab or on another device.");
    this.name = "CourseOutdatedError";
  }
}

/** The revision in saved data. Courses that haven't been saved since revisions were added have none, which means 0. */
function readRevision(raw: unknown): number {
  const revision = isRecord(raw) ? raw.revision : undefined;
  return typeof revision === "number" && Number.isSafeInteger(revision) && revision >= 0 ? revision : 0;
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

  async create(title: string): Promise<CreatedCourse> {
    const courses = this.read();
    if (courses.some((course) => course.title === title)) throw new TitleTakenError();
    const id = newCourseId();
    this.write([...courses, { ...newCourse(title), id, revision: 0 }]);
    return { id, revision: 0 };
  }

  async update(id: string, course: CourseContent, baseRevision: number): Promise<number> {
    // Read again each time, so this sees what other tabs have saved
    const courses = this.read();
    const index = this.indexOf(courses, id);
    if (courses[index].revision !== baseRevision) throw new CourseOutdatedError(courses[index]);
    if (courses.some((c) => c.id !== id && c.title === course.title)) throw new TitleTakenError();
    const revision = baseRevision + 1;
    this.write(courses.with(index, { ...course, id, revision }));
    return revision;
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
      return { raw: { ...(raw as object), id }, course: { ...course, id, revision: readRevision(raw) } };
    });
    if (changed) this.storage.setItem(STORAGE_KEY, JSON.stringify(withIds.map(({ raw }) => raw)));
    return withIds.map(({ course }) => course);
  }

  private write(courses: Course[]) {
    const saved = courses.map((course) => ({ id: course.id, revision: course.revision, ...serializeCourse(course) }));
    this.storage.setItem(STORAGE_KEY, JSON.stringify(saved));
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

const fromServer = (data: unknown): Course => ({ ...normalizeCourse(data), id: idFrom(data), revision: readRevision(data) });

export class RemoteCourseStore implements CourseStore {
  async list(): Promise<Course[]> {
    const data = await api("GET", "/api/courses");
    if (!Array.isArray(data)) throw new Error("The server sent something that isn't a list of courses.");
    return data.map(fromServer);
  }

  async get(id: string): Promise<Course> {
    return fromServer(await translated(api("GET", coursePath(id))));
  }

  async create(title: string): Promise<CreatedCourse> {
    const data = await translated(api("POST", "/api/courses", { title }));
    return { id: idFrom(data), revision: readRevision(data) };
  }

  async update(id: string, course: CourseContent, baseRevision: number): Promise<number> {
    return readRevision(await translated(api("PUT", coursePath(id), { ...serializeCourse(course), revision: baseRevision })));
  }

  async remove(id: string): Promise<void> {
    await api("DELETE", coursePath(id));
  }
}

/**
 * Turns the server's refusals into the errors both stores share. A 409 means the title is in use, or with the code
 * "outdated" that the course has changed; then the answer has the current one.
 */
async function translated<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      const { body } = error;
      if (isRecord(body) && body.code === "outdated") throw new CourseOutdatedError(fromServer(body.course));
      throw new TitleTakenError();
    }
    // Without a message, it's another server's 404 page rather than an answer about the course
    if (error instanceof ApiError && error.status === 404 && error.serverMessage !== null) throw new CourseNotFoundError();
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

  create(title: string): Promise<CreatedCourse> {
    return this.track(this.inner.create(title));
  }

  update(id: string, course: CourseContent, baseRevision: number): Promise<number> {
    return this.track(this.inner.update(id, course, baseRevision));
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
