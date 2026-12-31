/**
 * Calls to the server's /api routes.
 *
 * `api` resolves with the parsed JSON body and throws an `ApiError` for anything else, so callers
 * only write the success path and one `catch`. The body comes back as `unknown`: the server is
 * outside this program, so callers check what they got rather than trusting a type parameter.
 *
 * Every /api route answers in JSON, and errors are `{ error }` with a message meant for the user
 * (e.g. "Usernames are 3 to 30 letters…"). Anything else, such as a static host's 404 page when
 * there is no server at all, is treated as "no message".
 */

export class ApiError extends Error {
  /**
   * @param status The HTTP status, or 0 if no response arrived at all.
   * @param serverMessage The server's explanation, meant to be shown as is. Null when there is none,
   *   which means the server is down, crashed, or isn't there (e.g. working offline).
   * @param body The whole answer, if it was JSON. A few errors have more in it than a message.
   */
  constructor(
    readonly status: number,
    readonly serverMessage: string | null,
    readonly body?: unknown
  ) {
    super(serverMessage ?? (status === 0 ? "Can't reach the server." : `The server answered ${status}.`));
    this.name = "ApiError";
  }
}

type Listener = () => void;
const unauthorizedListeners = new Set<Listener>();

/**
 * Calls `listener` whenever a request is refused because there's no valid session, e.g. because it expired.
 * Returns a function that stops it.
 */
export function onUnauthorized(listener: Listener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

/** Whether `error` is the server refusing a request for lack of a valid session. */
export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

type Method = "GET" | "POST" | "PUT" | "DELETE";

export async function api(method: Method, path: string, body?: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    // fetch only throws when no response arrived at all
    throw new ApiError(0, null);
  }

  const content = await readJson(response);
  if (!response.ok) {
    // From /api/auth, a 401 is about the password that was sent, not the session
    if (response.status === 401 && !path.startsWith("/api/auth/")) unauthorizedListeners.forEach((listener) => listener());
    throw new ApiError(response.status, isRecord(content) && typeof content.error === "string" ? content.error : null, content);
  }
  return content;
}

/** The body if it's JSON, otherwise undefined (an empty body, or a page that isn't from our API). */
async function readJson(response: Response): Promise<unknown> {
  if (!response.headers.get("Content-Type")?.includes("application/json")) return undefined;
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The server's message for a failed request, or `fallback` when it sent none (e.g. it can't be reached). */
export function serverMessageOr(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.serverMessage !== null ? error.serverMessage : fallback;
}

/** A message to show for any error caught from `api` or the course stores. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

/**
 * Whether the browser has a valid session: true only for a clear yes from the server.
 * Throws an ApiError if the server can't be reached.
 */
export async function fetchLoggedIn(): Promise<boolean> {
  const data = await api("GET", "/api/user/loginStatus");
  return isRecord(data) && data.loggedIn === true;
}
