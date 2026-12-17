/**
 * The course types the app works with. They're the saved types from common/course.ts (where each field
 * is documented) plus an `id` on every node, assigned when a course is loaded.
 */
import type { StoredCourse, StoredGroup, StoredItem, WeightMode, WhatIfSettings } from "../../common/course";

export type { WeightMode, WhatIfSettings };

interface WithId {
  /** Assigned when a course is loaded; used for React keys and the collapsed set. Never saved. */
  id: number;
}

/** Something that gets a score, e.g. one homework or exam. */
export interface Item extends StoredItem, WithId {}

/** A category whose score is the weighted average of its children's. */
export interface Group extends Omit<StoredGroup, "children">, WithId {
  children: GradeNode[];
}

export type GradeNode = Item | Group;

export interface Course extends Omit<StoredCourse, "version" | "root" | "target" | "whatIf"> {
  /** The course itself: its children are the top-level categories. */
  root: Group;
  /** The grade the user is aiming for (in %), or null if none is set. */
  target: number | null;
  whatIf: WhatIfSettings;
}
