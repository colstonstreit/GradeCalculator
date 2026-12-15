export type ChildrenWeightMode = "forced equal" | "customizable" | "point-based";

/**
 * A node in a course's grade tree. Leaves have scores (pointsNum / pointsDenom);
 * inner nodes have children whose weighted scores combine into theirs.
 */
export interface Category {
  name: string;
  /** Can be null while the user has cleared the input */
  weight: number | null;
  pointsNum?: number | null;
  pointsDenom?: number | null;
  /** Legacy field from before point-based scores; read as a fallback for pointsNum */
  score?: number | null;
  children?: Category[];
  capped?: boolean;
  isBonus?: boolean;
  childrenWeightMode?: ChildrenWeightMode;
  dropCount?: number;
  /** Client-only: assigned for React keys, removed before saving */
  id?: number;
  /** Client-only: set when this item is dropped from its parent's average */
  isDropped?: boolean;
}

export interface WhatIfData {
  unknownX: Category | null | undefined;
  unknownY: Category | null | undefined;
  envSliderValues: Record<string, number>;
}

export interface Course {
  title: string;
  root: Category;
  desiredScore: number | null;
  whatIfData?: WhatIfData | null;
}
