/**
 * Checks on account details from clients. Each returns a message to send back with a 400, or null if the input is fine.
 * Course checks are in common/validateCourse.ts, shared with the client's definition of the format.
 */

const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,30}$/;

/** The username and password from a login or register request, if both are strings. */
export function readCredentials(body: unknown): { username: string; password: string } | null {
  if (typeof body !== "object" || body === null || !("username" in body) || !("password" in body)) return null;
  const { username, password } = body;
  if (typeof username !== "string" || typeof password !== "string") return null;
  return { username, password };
}

export function usernameProblem(username: string): string | null {
  return USERNAME_PATTERN.test(username) ? null : "Usernames are 3 to 30 letters, numbers, dots, dashes or underscores.";
}

export function passwordProblem(password: string): string | null {
  if (password.length < 8) return "Passwords need at least 8 characters.";
  if (password.length > 200) return "Passwords can be at most 200 characters.";
  return null;
}
