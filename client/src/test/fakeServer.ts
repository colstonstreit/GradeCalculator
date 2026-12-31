import { templateCourse, type StoredCourse } from "../../../common/course";

/** The password the fake server accepts, for any username. */
export const PASSWORD = "correct horse";

interface Call {
  method: string;
  path: string;
  body: unknown;
}

/**
 * A stand-in for the server's /api routes, for tests of the logged-in app. It keeps one user's courses in
 * memory and answers like the real routes do (JSON bodies, ids and revisions, 409 for a taken title or an outdated save, 404 for a missing course).
 * Install it with `vi.stubGlobal("fetch", server.fetch)`.
 */
export class FakeServer {
  /** The saved courses by id. */
  readonly courses = new Map<string, StoredCourse>();
  readonly calls: Call[] = [];
  private lastId = 0;
  /** How many times each course has been saved, by id. */
  private readonly revisions = new Map<string, number>();
  /** Whether the session is valid. Set to false to make it expire. */
  loggedIn = true;
  /** When true, no request gets an answer. */
  unreachable = false;
  /** When set, PUT requests wait for it before answering, to test what happens during a slow save. */
  holdSaves: Promise<void> | null = null;
  /** When true, PUT requests are carried out but their answers never arrive. */
  loseSaveAnswers = false;
  /** When set, PUT requests answer with this status instead of saving. */
  failSavesWith: number | null = null;

  constructor(...titles: string[]) {
    for (const title of titles) this.add(title);
  }

  /** The id of the course with this title. */
  idOf(title: string): string {
    for (const [id, course] of this.courses) if (course.title === title) return id;
    throw new Error(`The fake server has no course called "${title}".`);
  }

  private add(title: string): string {
    const id = `id-${++this.lastId}`;
    this.courses.set(id, templateCourse(title));
    return id;
  }

  /** Changes a course the way another tab or device would: by saving it. */
  saveElsewhere(id: string, change: (course: StoredCourse) => void) {
    const course = structuredClone(this.courses.get(id)!);
    change(course);
    this.store(id, course);
  }

  private store(id: string, course: StoredCourse): number {
    const revision = this.revisionOf(id) + 1;
    this.courses.set(id, course);
    this.revisions.set(id, revision);
    return revision;
  }

  private revisionOf(id: string): number {
    return this.revisions.get(id) ?? 0;
  }

  private isTaken(title: string, exceptId?: string): boolean {
    return [...this.courses].some(([id, course]) => id !== exceptId && course.title === title);
  }

  /** The PUT requests so far: which path each went to, and what it sent. */
  saves(): { path: string; course: StoredCourse }[] {
    return this.calls.filter((c) => c.method === "PUT").map((c) => ({ path: c.path, course: c.body as StoredCourse }));
  }

  readonly fetch = async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const method = init.method ?? "GET";
    const path = decodeURIComponent(input instanceof Request ? input.url : String(input));
    const body: unknown = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    this.calls.push({ method, path, body });
    if (this.unreachable) throw new TypeError("Failed to fetch");
    return this.answer(method, path, body);
  };

  private async answer(method: string, path: string, body: unknown): Promise<Response> {
    if (path === "/api/user/loginStatus") return json(200, { loggedIn: this.loggedIn });
    if (path === "/api/auth/login") {
      this.loggedIn = (body as { password: string }).password === PASSWORD;
      return this.loggedIn ? json(200, { message: "Logged in." }) : json(401, { error: "Invalid username or password." });
    }
    if (path === "/api/auth/logout") {
      this.loggedIn = false;
      return json(200, { message: "Logged out." });
    }
    if (!this.loggedIn) return json(401, { error: "You are not logged in." });

    if (path === "/api/courses") {
      if (method === "GET")
        return json(
          200,
          [...this.courses].map(([id, course]) => ({ id, revision: this.revisionOf(id), ...course }))
        );
      const { title } = body as { title: string };
      if (this.isTaken(title)) return json(409, { error: "You already have a course with this name." });
      return json(201, { id: this.add(title), revision: 0 });
    }

    const id = path.replace(/^\/api\/courses\//, "");
    const course = this.courses.get(id);
    if (!course) return json(404, { error: "That course doesn't exist." });
    switch (method) {
      case "GET":
        return json(200, { id, revision: this.revisionOf(id), ...course });
      case "PUT": {
        await this.holdSaves;
        if (this.failSavesWith !== null) return json(this.failSavesWith, { error: "Something went wrong on the server." });
        const { revision, ...saved } = body as StoredCourse & { revision: number };
        // Looked up again, since it may have changed during holdSaves
        const current = this.courses.get(id);
        if (!current) return json(404, { error: "That course doesn't exist." });
        if (revision !== this.revisionOf(id)) {
          const course = { id, revision: this.revisionOf(id), ...current };
          return json(409, { error: "This course was changed in another tab.", code: "outdated", course });
        }
        if (this.isTaken(saved.title, id)) return json(409, { error: "You already have a course with this name." });
        const next = this.store(id, saved);
        if (this.loseSaveAnswers) throw new TypeError("Failed to fetch");
        return json(200, { revision: next });
      }
      case "DELETE":
        this.courses.delete(id);
        return json(200, { message: "Course deleted." });
    }
    return json(404, { error: "No such API route." });
  }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
