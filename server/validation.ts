/**
 * Checks on what clients send. Each returns a message to send back with a 400, or null if the input is fine.
 * The course checks mirror the saved format (version 2) in the client's lib/courseFormat.ts.
 */

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isNonNegative = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

/** Matches the client's name limit (nameRegex in components/Inputs.tsx). */
const MAX_NAME_LENGTH = 40;
/** Matches the client's course title input. */
const MAX_TITLE_LENGTH = 60;
/** The deepest a node may sit (the root's children are at depth 0). Matches MAX_DEPTH in the client's lib/treeUtil.ts. */
const MAX_DEPTH = 3;
/** Far more than any real course, but stops anyone storing huge documents. */
const MAX_NODES = 1000;

const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,30}$/;
const WEIGHT_MODES = ["equal", "custom", "points"];

export function readCredentials(body: unknown): { username: string; password: string } | null {
  if (!isRecord(body) || typeof body.username !== "string" || typeof body.password !== "string") return null;
  return { username: body.username, password: body.password };
}

export function usernameProblem(username: string): string | null {
  return USERNAME_PATTERN.test(username) ? null : "Usernames are 3 to 30 letters, numbers, dots, dashes or underscores.";
}

export function passwordProblem(password: string): string | null {
  if (password.length < 8) return "Passwords need at least 8 characters.";
  if (password.length > 200) return "Passwords can be at most 200 characters.";
  return null;
}

export function titleProblem(title: string): string | null {
  if (!title.trim()) return "The course needs a name.";
  if (title.trim().length > MAX_TITLE_LENGTH) return `Course names can be at most ${MAX_TITLE_LENGTH} characters.`;
  return null;
}

/** Checks a course as the client saves it (StoredCourse in client/src/lib/courseFormat.ts). */
export function courseBodyProblem(body: unknown): string | null {
  if (!isRecord(body)) return "Expected a course.";
  if (body.version !== 2) return "Unsupported course format.";
  const titleError = titleProblem(typeof body.title === "string" ? body.title : "");
  if (titleError) return titleError;
  if (body.target !== null && !isNonNegative(body.target)) return "Invalid target grade.";
  if (!isWhatIf(body.whatIf)) return "Invalid What-if settings.";

  let nodeCount = 0;
  function isNode(raw: unknown, depth: number): boolean {
    nodeCount++;
    if (!isRecord(raw) || nodeCount > MAX_NODES || depth > MAX_DEPTH) return false;
    if (typeof raw.name !== "string" || raw.name.length > MAX_NAME_LENGTH) return false;
    if (!isNonNegative(raw.weight) || typeof raw.isBonus !== "boolean") return false;

    if (raw.kind === "item") {
      return (raw.earned === null || isNonNegative(raw.earned)) && isNonNegative(raw.possible) && raw.possible > 0;
    }
    return (
      raw.kind === "group" &&
      typeof raw.weightMode === "string" &&
      WEIGHT_MODES.includes(raw.weightMode) &&
      isNonNegative(raw.dropCount) &&
      Number.isInteger(raw.dropCount) &&
      typeof raw.capped === "boolean" &&
      Array.isArray(raw.children) &&
      raw.children.every((child) => isNode(child, depth + 1))
    );
  }

  const root = body.root;
  if (!isRecord(root) || root.kind !== "group" || !isNode(root, -1)) return "Invalid course data.";
  return null;
}

function isWhatIf(raw: unknown): boolean {
  if (!isRecord(raw) || !isRecord(raw.sliders)) return false;
  const isAxis = (axis: unknown) => axis === null || (typeof axis === "string" && axis.length <= MAX_NAME_LENGTH);
  const sliders = Object.values(raw.sliders);
  return isAxis(raw.xAxis) && isAxis(raw.yAxis) && sliders.length <= MAX_NODES && sliders.every(isNonNegative);
}
