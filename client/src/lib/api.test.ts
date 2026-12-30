import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, fetchLoggedIn, onUnauthorized, serverMessageOr } from "./api";

/** Makes the next fetch answer with this body and status. */
function answer(status: number, body: string, contentType: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { status, headers: { "Content-Type": contentType } }))
  );
}

/** The error `promise` rejects with. */
async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e
  );
  if (!(error instanceof ApiError)) throw new Error("Expected an ApiError");
  return error;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("api", () => {
  it("resolves with the JSON body", async () => {
    answer(200, '{"loggedIn":true}', "application/json; charset=utf-8");
    expect(await api("GET", "/api/user/loginStatus")).toEqual({ loggedIn: true });
  });

  it("sends a JSON body", async () => {
    answer(200, '{"message":"ok"}', "application/json");
    await api("POST", "/api/courses", { title: "CS 101" });
    expect(fetch).toHaveBeenCalledWith("/api/courses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"title":"CS 101"}',
    });
  });

  it("passes on the server's message for errors", async () => {
    answer(409, '{"error":"You already have a course with this name."}', "application/json");
    const error = await failure(api("POST", "/api/courses", { title: "CS 101" }));
    expect(error.status).toBe(409);
    expect(error.serverMessage).toBe("You already have a course with this name.");
  });

  it("has no message for pages that aren't from the API, like a static host's 404", async () => {
    answer(404, "<!DOCTYPE html><h1>Not found</h1>", "text/html");
    const error = await failure(api("POST", "/api/auth/login", {}));
    expect(error.serverMessage).toBeNull();
    expect(serverMessageOr(error, "Can't reach the server.")).toBe("Can't reach the server.");
  });

  it("reports status 0 when no response arrives", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      })
    );
    const error = await failure(api("GET", "/api/courses"));
    expect(error.status).toBe(0);
    expect(error.serverMessage).toBeNull();
  });
});

describe("onUnauthorized", () => {
  it("is told when a request has no valid session, but not about a wrong password", async () => {
    const listener = vi.fn();
    const stop = onUnauthorized(listener);
    answer(401, '{"error":"Invalid username or password."}', "application/json");
    await failure(api("POST", "/api/auth/login", {}));
    answer(404, '{"error":"That course doesn\'t exist."}', "application/json");
    await failure(api("GET", "/api/courses/1"));
    expect(listener).not.toHaveBeenCalled();

    answer(401, '{"error":"You are not logged in."}', "application/json");
    await failure(api("GET", "/api/courses"));
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    await failure(api("GET", "/api/courses"));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("fetchLoggedIn", () => {
  it("is true only for a clear yes", async () => {
    answer(200, '{"loggedIn":true}', "application/json");
    expect(await fetchLoggedIn()).toBe(true);
    answer(200, '{"loggedIn":false}', "application/json");
    expect(await fetchLoggedIn()).toBe(false);
  });

  it("is false when a static host answers with the app's page instead", async () => {
    answer(200, "<!DOCTYPE html><div id=root></div>", "text/html");
    expect(await fetchLoggedIn()).toBe(false);
  });
});
