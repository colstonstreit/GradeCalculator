/**
 * Converting courses to and from their saved form (localStorage, the server and export files),
 * which is defined in common/course.ts.
 *
 * The rest of the app only sees `Course`. Saved data is read through `normalizeCourse`, which also
 * accepts the formats before version 3, and written through `serializeCourse`.
 */
import { DEFAULT_TARGET, FORMAT_VERSION, MAX_TITLE_LENGTH, emptyWhatIf, templateCourse, type StoredCourse } from "../../../common/course";
import type { CourseContent, GradeNode, Item, WeightMode, WhatIfSettings } from "../types";
import { withUniqueNames } from "./gradeTree";
import { ungradedItems } from "./grading";
import { newGroup, newItem, reserveId } from "./nodes";

/** A new course from the template in common/course.ts, the same one the server uses. */
export function newCourse(title: string): CourseContent {
  return normalizeCourse(templateCourse(title));
}

// ---- Writing ----

/** The course as it's saved. Its id isn't included: that belongs to the place it's saved in (see courseStore.ts). */
export function serializeCourse(course: CourseContent): StoredCourse {
  return {
    version: FORMAT_VERSION,
    title: course.title,
    root: course.root,
    target: course.target,
    whatIf: course.whatIf,
  };
}

// ---- Reading ----

export class InvalidCourseError extends Error {
  constructor() {
    super("That isn't a saved course.");
  }
}

/** Reads a saved course in any format, filling in defaults, missing ids, and numbers for repeated names. */
export function normalizeCourse(raw: unknown): CourseContent {
  if (!isRecord(raw) || typeof raw.title !== "string") throw new InvalidCourseError();
  // Before any new ids are given out, so none of them matches one that's saved further on
  reserveSavedIds(raw.root);
  const root = readNode(raw.root, new Set());
  if (root.kind !== "group") throw new InvalidCourseError();

  // The What-if settings are read first: older formats refer to items by the names they were saved with
  const whatIf = readWhatIf(raw, root);
  return { title: raw.title, root: withUniqueNames(root), target: readTarget(raw), whatIf };
}

/** Far more than any course reaches. A larger id in a damaged file is replaced, so ids never run out of exact numbers. */
const MAX_SAVED_ID = 1_000_000_000;

function savedId(raw: unknown): number | undefined {
  return typeof raw === "number" && Number.isInteger(raw) && raw > 0 && raw <= MAX_SAVED_ID ? raw : undefined;
}

function reserveSavedIds(raw: unknown) {
  if (!isRecord(raw)) return;
  reserveId(savedId(raw.id) ?? 0);
  if (Array.isArray(raw.children)) raw.children.forEach(reserveSavedIds);
}

/** `usedIds` holds the ids read so far. A node without an id (as before version 3), or with a repeated one, gets a fresh one. */
function readNode(raw: unknown, usedIds: Set<number>): GradeNode {
  if (!isRecord(raw)) throw new InvalidCourseError();
  const saved = savedId(raw.id);
  const id = saved !== undefined && !usedIds.has(saved) ? saved : undefined;
  if (id !== undefined) usedIds.add(id);
  const common = {
    id,
    name: typeof raw.name === "string" ? raw.name : "",
    // Before version 2, a weight input left empty was saved as null
    weight: nonNegative(raw.weight) ?? 0,
    isBonus: raw.isBonus === true,
  };

  if (Array.isArray(raw.children)) {
    return newGroup({
      ...common,
      children: raw.children.map((child) => readNode(child, usedIds)),
      weightMode: readWeightMode(raw.weightMode ?? raw.childrenWeightMode),
      dropCount: Math.floor(nonNegative(raw.dropCount) ?? 0),
      capped: raw.capped === true,
    });
  }

  return newItem({
    ...common,
    // Before version 2 these were `pointsNum` (or, earlier still, `score` out of 100) and `pointsDenom`
    earned: nonNegative(raw.earned) ?? nonNegative(raw.pointsNum) ?? nonNegative(raw.score) ?? null,
    possible: positive(raw.possible) ?? positive(raw.pointsDenom) ?? 100,
  });
}

const OLD_WEIGHT_MODES = new Map<unknown, WeightMode>([
  ["forced equal", "equal"],
  ["customizable", "custom"],
  ["point-based", "points"],
]);

function readWeightMode(raw: unknown): WeightMode {
  if (raw === "equal" || raw === "custom" || raw === "points") return raw;
  return OLD_WEIGHT_MODES.get(raw) ?? "custom";
}

function readTarget(raw: Record<string, unknown>): number | null {
  // Before version 2 this was `desiredScore`
  const key = "target" in raw ? "target" : "desiredScore" in raw ? "desiredScore" : null;
  if (key === null) return DEFAULT_TARGET;
  return nonNegative(raw[key]);
}

function readWhatIf(raw: Record<string, unknown>, root: GradeNode): WhatIfSettings {
  // Before version 2 this was `whatIfData`, holding copies of the axis items and `envSliderValues`
  const saved = raw.whatIf ?? raw.whatIfData;
  if (!isRecord(saved)) return emptyWhatIf();

  const items = allItems(root);
  const byId = typeof raw.version === "number" && raw.version >= 3;
  const ungraded = new Set(ungradedItems(root));
  /** The items a saved axis or slider refers to: by id, or before version 3 by name, which several items could share. */
  const itemsFor = (ref: unknown) => items.filter((item) => (byId ? item.id === Number(ref) : item.name === ref));

  const axis = (value: unknown, old: unknown): number | null => {
    const ref = value ?? (isRecord(old) ? old.name : null);
    if (typeof ref !== (byId ? "number" : "string")) return null;
    const matches = itemsFor(ref);
    return (matches.find((item) => ungraded.has(item)) ?? matches.at(0))?.id ?? null;
  };

  const sliders: Record<number, number> = {};
  const savedSliders = saved.sliders ?? saved.envSliderValues;
  if (isRecord(savedSliders)) {
    for (const [ref, value] of Object.entries(savedSliders)) {
      const score = nonNegative(value);
      if (score !== null) for (const item of itemsFor(ref)) sliders[item.id] = score;
    }
  }
  return { xAxis: axis(saved.xAxis, saved.unknownX), yAxis: axis(saved.yAxis, saved.unknownY), sliders };
}

function allItems(node: GradeNode): Item[] {
  return node.kind === "item" ? [node] : node.children.flatMap(allItems);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonNegative(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function positive(value: unknown): number | null {
  const n = nonNegative(value);
  return n !== null && n > 0 ? n : null;
}

/** `title`, or if it's taken, the first free one like "CS 2110 (2)". Shortened if needed to stay within the length limit. */
export function freeTitle(title: string, taken: ReadonlySet<string>): string {
  let free = title.slice(0, MAX_TITLE_LENGTH).trim();
  for (let n = 2; taken.has(free); n++) {
    const suffix = ` (${n})`;
    free = title.slice(0, MAX_TITLE_LENGTH - suffix.length).trim() + suffix;
  }
  return free;
}

/** A course title made safe to use as a file name: characters that some systems don't allow become "-". */
export function exportFileName(title: string): string {
  return title.replace(/[/\\:*?"<>|]/g, "-").trim() || "course";
}
