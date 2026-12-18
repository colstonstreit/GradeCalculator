import { templateCourse, type StoredCourse } from "../../../common/course";

interface Call {
  method: string;
  path: string;
  body: unknown;
}

/**
 * A stand-in for the server's /api routes, for tests of the logged-in app. It keeps one user's courses in
 * memory and answers like the real routes do (JSON bodies, 409 for a taken title, 404 for a missing course).
 * Install it with `vi.stubGlobal("fetch", server.fetch)`.
 */
export class FakeServer {
  readonly courses = new Map<string, StoredCourse>();
  readonly calls: Call[] = [];
  loggedIn = true;
  /** When set, PUT requests wait for it before answering, to test what happens during a slow save. */
  holdSaves: Promise<void> | null = null;
  /** When set, PUT requests answer with this status instead of saving. */
  failSavesWith: number | null = null;

  constructor(...titles: string[]) {
    for (const title of titles) this.courses.set(title, templateCourse(title));
  }

  /** The PUT requests so far: which title each saved to, and what it sent. */
  saves(): { path: string; course: StoredCourse }[] {
    return this.calls.filter((c) => c.method === "PUT").map((c) => ({ path: c.path, course: c.body as StoredCourse }));
  }

  readonly fetch = async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const method = init.method ?? "GET";
    const path = decodeURIComponent(String(input));
    const body: unknown = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    this.calls.push({ method, path, body });
    return this.answer(method, path, body);
  };

  private async answer(method: string, path: string, body: unknown): Promise<Response> {
    if (path === "/api/user/loginStatus") return json(200, { loggedIn: this.loggedIn });
    if (!this.loggedIn) return json(401, "You are not logged in.");

    if (path === "/api/courses") {
      if (method === "GET") return json(200, [...this.courses.values()]);
      const { title } = body as { title: string };
      if (this.courses.has(title)) return json(409, "You already have a course with this name.");
      this.courses.set(title, templateCourse(title));
      return json(201, "Course created.");
    }

    const title = path.replace(/^\/api\/courses\//, "");
    const course = this.courses.get(title);
    if (!course) return json(404, "That course doesn't exist.");
    switch (method) {
      case "GET":
        return json(200, course);
      case "PUT": {
        await this.holdSaves;
        if (this.failSavesWith !== null) return json(this.failSavesWith, "Something went wrong on the server.");
        const saved = body as StoredCourse;
        if (saved.title !== title && this.courses.has(saved.title)) return json(409, "You already have a course with this name.");
        this.courses.delete(title);
        this.courses.set(saved.title, saved);
        return json(200, "Course saved.");
      }
      case "DELETE":
        this.courses.delete(title);
        return json(200, "Course deleted.");
    }
    return json(404, "No such API route.");
  }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
