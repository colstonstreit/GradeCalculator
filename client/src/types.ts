/**
 * How a group weights its children:
 * - "equal": every non-bonus child counts the same (weight 1)
 * - "custom": the user sets each child's weight
 * - "points": each item's weight is its points possible
 */
export type WeightMode = "equal" | "custom" | "points";

interface NodeBase {
  /** Assigned when a course is loaded; used for React keys and the collapsed set. Never saved. */
  id: number;
  name: string;
  /** Relative to the node's siblings. 0 means it doesn't count. */
  weight: number;
  /** Adds to the parent's score without adding to its total weight. */
  isBonus: boolean;
}

/** Something that gets a score, e.g. one homework or exam. */
export interface Item extends NodeBase {
  kind: "item";
  /** Points earned, or null while ungraded. */
  earned: number | null;
  /** Points possible. Always above 0. */
  possible: number;
}

/** A category whose score is the weighted average of its children's. */
export interface Group extends NodeBase {
  kind: "group";
  children: GradeNode[];
  weightMode: WeightMode;
  /** How many of the lowest-scoring children to leave out (only offered in "equal" mode). */
  dropCount: number;
  /** Whether the group's score stops at 100%. */
  capped: boolean;
}

export type GradeNode = Item | Group;

/** What the What-if chart was showing, so it comes back the same way. Items are referred to by name. */
export interface WhatIfSettings {
  xAxis: string | null;
  yAxis: string | null;
  /** Assumed score (in %) for each other ungraded item. */
  sliders: Record<string, number>;
}

export interface Course {
  title: string;
  /** The course itself: its children are the top-level categories. */
  root: Group;
  /** The grade the user is aiming for (in %), or null if none is set. */
  target: number | null;
  whatIf: WhatIfSettings;
}
