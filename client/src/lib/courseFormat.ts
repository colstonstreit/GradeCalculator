/**
 * Converting courses to and from their saved form (localStorage, the server and export files).
 *
 * The rest of the app only sees `Course`. Saved data is read through `normalizeCourse`, which also
 * accepts the format used before version 2, and written through `serializeCourse`.
 */
import type { Course, GradeNode, Group, Item, WeightMode, WhatIfSettings } from "../types";
import { newGroup, newItem } from "./nodes";

export const FORMAT_VERSION = 2;

/** Used when a saved course has no target at all (e.g. a template export). */
const DEFAULT_TARGET = 90;

export type StoredItem = Omit<Item, "id">;
export type StoredGroup = Omit<Group, "id" | "children"> & { children: StoredNode[] };
export type StoredNode = StoredItem | StoredGroup;

export interface StoredCourse {
  version: typeof FORMAT_VERSION;
  title: string;
  root: StoredGroup;
  /** Left out of template exports, so importing one gives the default target. */
  target?: number | null;
  whatIf?: WhatIfSettings;
}

export function emptyWhatIf(): WhatIfSettings {
  return { xAxis: null, yAxis: null, sliders: {} };
}

// ---- Writing ----

export function serializeCourse(course: Course): StoredCourse {
  return {
    version: FORMAT_VERSION,
    title: course.title,
    root: serializeGroup(course.root),
    target: course.target,
    whatIf: course.whatIf,
  };
}

function serializeGroup({ id: _id, children, ...rest }: Group): StoredGroup {
  return { ...rest, children: children.map(serializeNode) };
}

function serializeNode(node: GradeNode): StoredNode {
  if (node.kind === "group") return serializeGroup(node);
  const { id: _id, ...rest } = node;
  return rest;
}

// ---- Reading ----

export class InvalidCourseError extends Error {
  constructor() {
    super("That isn't a saved course.");
  }
}

/** Reads a saved course in any format, filling in defaults and giving every node a fresh id. */
export function normalizeCourse(raw: unknown): Course {
  if (!isRecord(raw) || typeof raw.title !== "string") throw new InvalidCourseError();
  const root = readNode(raw.root);
  if (root.kind !== "group") throw new InvalidCourseError();

  return { title: raw.title, root, target: readTarget(raw), whatIf: readWhatIf(raw) };
}

function readNode(raw: unknown): GradeNode {
  if (!isRecord(raw)) throw new InvalidCourseError();
  const common = {
    name: typeof raw.name === "string" ? raw.name : "",
    // Before version 2, a weight input left empty was saved as null
    weight: nonNegative(raw.weight) ?? 0,
    isBonus: raw.isBonus === true,
  };

  if (Array.isArray(raw.children)) {
    return newGroup({
      ...common,
      children: raw.children.map(readNode),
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

function readWhatIf(raw: Record<string, unknown>): WhatIfSettings {
  // Before version 2 this was `whatIfData`, holding copies of the axis items and `envSliderValues`
  const saved = raw.whatIf ?? raw.whatIfData;
  if (!isRecord(saved)) return emptyWhatIf();
  const axis = (value: unknown, old: unknown) =>
    typeof value === "string" ? value : isRecord(old) && typeof old.name === "string" ? old.name : null;

  const sliders: Record<string, number> = {};
  const savedSliders = saved.sliders ?? saved.envSliderValues;
  if (isRecord(savedSliders)) {
    for (const [name, value] of Object.entries(savedSliders)) {
      if (typeof value === "number" && Number.isFinite(value)) sliders[name] = value;
    }
  }
  return { xAxis: axis(saved.xAxis, saved.unknownX), yAxis: axis(saved.yAxis, saved.unknownY), sliders };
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
