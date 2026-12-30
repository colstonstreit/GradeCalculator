/**
 * Checks that a course from a client matches the saved format in course.ts. The server runs these before
 * saving anything, so a bug or a hand-made request can't store a course the client can't load.
 * Each returns a message to send back with a 400, or null if the input is fine.
 */
import { FORMAT_VERSION, MAX_DEPTH, MAX_NAME_LENGTH, MAX_TITLE_LENGTH, type WeightMode } from "./course";
import { nameKey } from "./names";

/** Far more than any real course, but stops anyone storing huge documents. */
const MAX_NODES = 1000;

const WEIGHT_MODES: readonly string[] = ["equal", "custom", "points"] satisfies WeightMode[];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const isNonNegative = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

const isId = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;

export function titleProblem(title: string): string | null {
  if (!title.trim()) return "The course needs a name.";
  if (title.trim().length > MAX_TITLE_LENGTH) return `Course names can be at most ${MAX_TITLE_LENGTH} characters.`;
  return null;
}

/** Checks a whole course as the client saves it. Unlike template exports, saves always include `target` and `whatIf`. */
export function courseBodyProblem(body: unknown): string | null {
  if (!isRecord(body)) return "Expected a course.";
  if (body.version !== FORMAT_VERSION) return "Unsupported course format.";
  const titleError = titleProblem(typeof body.title === "string" ? body.title : "");
  if (titleError) return titleError;
  if (body.target !== null && !isNonNegative(body.target)) return "Invalid target grade.";
  if (!isWhatIf(body.whatIf)) return "Invalid What-if settings.";

  let nodeCount = 0;
  const ids = new Set<number>();
  const names = new Set<string>();
  /** The first name found on two nodes (see names.ts). */
  let repeatedName = null as string | null; // TypeScript doesn't see isNode set it

  function isNode(raw: unknown, depth: number): boolean {
    nodeCount++;
    if (!isRecord(raw) || nodeCount > MAX_NODES || depth > MAX_DEPTH) return false;
    if (!isId(raw.id) || ids.has(raw.id)) return false;
    ids.add(raw.id);
    if (typeof raw.name !== "string" || raw.name.length > MAX_NAME_LENGTH) return false;
    // The root's name is never shown, so it doesn't count
    const key = depth < 0 ? "" : nameKey(raw.name);
    if (key && names.has(key)) repeatedName ??= raw.name.trim();
    names.add(key);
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

  // The root sits one level above its children, which are at depth 0
  const root = body.root;
  if (!isRecord(root) || root.kind !== "group" || !isNode(root, -1)) return "Invalid course data.";
  if (repeatedName !== null) return `The name "${repeatedName}" is used more than once.`;
  return null;
}

function isWhatIf(raw: unknown): boolean {
  if (!isRecord(raw) || !isRecord(raw.sliders)) return false;
  const isAxis = (axis: unknown) => axis === null || isId(axis);
  const sliders = Object.entries(raw.sliders);
  return (
    isAxis(raw.xAxis) &&
    isAxis(raw.yAxis) &&
    sliders.length <= MAX_NODES &&
    sliders.every(([id, value]) => isId(Number(id)) && isNonNegative(value))
  );
}
