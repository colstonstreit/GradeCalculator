/**
 * Where courses are saved: in this browser's localStorage when logged out, on the server when logged in.
 * Both stores have the same methods, so the rest of the app doesn't care which one it has
 * (see `store` in context/CoursesContext.tsx). Either way, courses are read through normalizeCourse and
 * written through serializeCourse.
 */
import { api, ApiError } from "./api";
import { newCourse, normalizeCourse, serializeCourse } from "./courseFormat";
import type { Course } from "../types";

export interface CourseStore {
  list(): Promise<Course[]>;
  /** Throws CourseNotFoundError (or an ApiError) if there's no course with this title. */
  get(title: string): Promise<Course>;
  /** Adds a new course from the template. Throws TitleTakenError if the title is in use. */
  create(title: string): Promise<void>;
  /** Replaces the course saved as `originalTitle`, which may also rename it. Throws TitleTakenError if the new title is in use. */
  update(originalTitle: string, course: Course): Promise<void>;
  remove(title: string): Promise<void>;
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

export class LocalCourseStore implements CourseStore {
  /** `storage` is only swapped out in tests. */
  constructor(private readonly storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {}

  async list(): Promise<Course[]> {
    return this.read();
  }

  async get(title: string): Promise<Course> {
    const courses = this.read();
    return courses[this.indexOf(courses, title)];
  }

  async create(title: string): Promise<void> {
    const courses = this.read();
    if (courses.some((course) => course.title === title)) throw new TitleTakenError();
    this.write([...courses, newCourse(title)]);
  }

  async update(originalTitle: string, course: Course): Promise<void> {
    const courses = this.read();
    const index = this.indexOf(courses, originalTitle);
    if (course.title !== originalTitle && courses.some((c) => c.title === course.title)) throw new TitleTakenError();
    this.write(courses.with(index, course));
  }

  async remove(title: string): Promise<void> {
    const courses = this.read();
    const index = this.indexOf(courses, title);
    this.write(courses.toSpliced(index, 1));
  }

  private read(): Course[] {
    const saved: unknown = JSON.parse(this.storage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.map(normalizeCourse) : [];
  }

  private write(courses: Course[]) {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(courses.map(serializeCourse)));
  }

  private indexOf(courses: Course[], title: string): number {
    const index = courses.findIndex((course) => course.title === title);
    if (index < 0) throw new CourseNotFoundError();
    return index;
  }
}

// ---- Logged in: the server ----

/** Titles can hold characters that mean something in a URL, like "#", "?" or "/". */
const coursePath = (title: string) => `/api/courses/${encodeURIComponent(title)}`;

export class RemoteCourseStore implements CourseStore {
  async list(): Promise<Course[]> {
    const data = await api("GET", "/api/courses");
    if (!Array.isArray(data)) throw new Error("The server sent something that isn't a list of courses.");
    return data.map(normalizeCourse);
  }

  async get(title: string): Promise<Course> {
    return normalizeCourse(await api("GET", coursePath(title)));
  }

  async create(title: string): Promise<void> {
    await titleChecked(api("POST", "/api/courses", { title }));
  }

  async update(originalTitle: string, course: Course): Promise<void> {
    await titleChecked(api("PUT", coursePath(originalTitle), serializeCourse(course)));
  }

  async remove(title: string): Promise<void> {
    await api("DELETE", coursePath(title));
  }
}

/** The server answers 409 Conflict when a title is already in use. */
async function titleChecked(request: Promise<unknown>): Promise<void> {
  try {
    await request;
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
  private readonly pending = new Set<Promise<void>>();

  constructor(private readonly inner: CourseStore) {}

  list(): Promise<Course[]> {
    return this.inner.list();
  }

  get(title: string): Promise<Course> {
    return this.inner.get(title);
  }

  create(title: string): Promise<void> {
    return this.track(this.inner.create(title));
  }

  update(originalTitle: string, course: Course): Promise<void> {
    return this.track(this.inner.update(originalTitle, course));
  }

  remove(title: string): Promise<void> {
    return this.track(this.inner.remove(title));
  }

  /** Resolves once every write started so far has finished, whether or not it succeeded. */
  async settled(): Promise<void> {
    await Promise.allSettled([...this.pending]);
  }

  private track(write: Promise<void>): Promise<void> {
    this.pending.add(write);
    // The caller handles failures; this only notes when the write is over
    write.then(
      () => this.pending.delete(write),
      () => this.pending.delete(write)
    );
    return write;
  }
}
