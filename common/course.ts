/**
 * A course as it's saved: in localStorage, in MongoDB, and in export files.
 * Used by both the client and the server, so the two always agree on the format and its limits.
 *
 * The client reads and writes it in client/src/lib/courseFormat.ts, which also converts older formats.
 */

/** Bump when the saved shape changes, and update the client's normalizeCourse to read the old one. */
export const FORMAT_VERSION = 3;

/** The deepest a node may sit (the root's children are at depth 0). */
export const MAX_DEPTH = 3;
export const MAX_NAME_LENGTH = 40;
export const MAX_TITLE_LENGTH = 60;
/** Used for new courses, and when a saved course has no target at all (e.g. a template export). */
export const DEFAULT_TARGET = 90;

/**
 * How a group weights its children:
 * - "equal": every non-bonus child counts the same (weight 1)
 * - "custom": the user sets each child's weight
 * - "points": each item's weight is its points possible
 */
export type WeightMode = "equal" | "custom" | "points";

interface StoredNodeBase {
  /** A positive whole number, unique within the course. It stays the same when the node is renamed, moved or saved. */
  id: number;
  /** Which names may repeat is explained in names.ts. */
  name: string;
  /** Relative to the node's siblings. 0 means it doesn't count. */
  weight: number;
  /** Adds to the parent's score without adding to its total weight. */
  isBonus: boolean;
}

/** Something that gets a score, e.g. one homework or exam. */
export interface StoredItem extends StoredNodeBase {
  kind: "item";
  /** Points earned, or null while ungraded. */
  earned: number | null;
  /** Points possible. Always above 0. */
  possible: number;
}

/** A category whose score is the weighted average of its children's. */
export interface StoredGroup extends StoredNodeBase {
  kind: "group";
  children: StoredNode[];
  weightMode: WeightMode;
  /** How many of the lowest-scoring children to leave out (only offered in "equal" mode). */
  dropCount: number;
  /** Whether the group's score stops at 100%. */
  capped: boolean;
}

export type StoredNode = StoredItem | StoredGroup;

/** What the What-if chart was showing, so it comes back the same way. Items are referred to by id. */
export interface WhatIfSettings {
  xAxis: number | null;
  yAxis: number | null;
  /** Assumed score (in %) for each other ungraded item, by item id. */
  sliders: Record<number, number>;
}

export interface StoredCourse {
  version: typeof FORMAT_VERSION;
  title: string;
  /** The course itself: its children are the top-level categories. */
  root: StoredGroup;
  /** The grade the user is aiming for (in %), or null if none is set. Left out of template exports. */
  target?: number | null;
  /** Left out of template exports. */
  whatIf?: WhatIfSettings;
}

export function emptyWhatIf(): WhatIfSettings {
  return { xAxis: null, yAxis: null, sliders: {} };
}

/** A new course: Homework 50%, Midterm 25%, Final 25%, aiming for 90%. */
export function templateCourse(title: string): StoredCourse {
  const item = (id: number, name: string, weight: number): StoredItem => ({
    kind: "item",
    id,
    name,
    weight,
    isBonus: false,
    earned: null,
    possible: 100,
  });
  return {
    version: FORMAT_VERSION,
    title,
    root: {
      kind: "group",
      id: 1,
      name: "Root",
      weight: 100,
      isBonus: false,
      weightMode: "custom",
      dropCount: 0,
      capped: false,
      children: [item(2, "Homework", 50), item(3, "Midterm", 25), item(4, "Final", 25)],
    },
    target: DEFAULT_TARGET,
    whatIf: emptyWhatIf(),
  };
}
