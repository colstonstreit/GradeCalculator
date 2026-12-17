import { normalizeCourse } from "./courseFormat";

/** Turns a saved course into the root node the app works with. */
export function load(saved: unknown) {
  return normalizeCourse(saved).root;
}

/**
 * Courses in the saved format used before the data model reshape (no `version` field).
 * Tests load these as-is, so they also check that old saved data and old export files still read correctly.
 */

/** Custom weights 50/25/25, one item ungraded. Grade: (50·90 + 25·80) / 75 = 86.67 */
export const customWeights = {
  title: "Custom weights",
  desiredScore: 90,
  root: {
    name: "Root",
    weight: 100,
    children: [
      { name: "Homework", weight: 50, pointsNum: 90, pointsDenom: 100 },
      { name: "Midterm", weight: 25, pointsNum: 80, pointsDenom: 100 },
      { name: "Final", weight: 25, pointsNum: null, pointsDenom: 100 },
    ],
  },
} as const;

/** A group inside the root. Homework = (80 + 90) / 2 = 85. Grade: (40·85 + 60·70) / 100 = 76 */
export const nested = {
  title: "Nested",
  desiredScore: null,
  root: {
    name: "Root",
    weight: 100,
    children: [
      {
        name: "Homework",
        weight: 40,
        childrenWeightMode: "customizable",
        children: [
          { name: "HW 1", weight: 1, pointsNum: 8, pointsDenom: 10 },
          { name: "HW 2", weight: 1, pointsNum: 18, pointsDenom: 20 },
        ],
      },
      { name: "Exam", weight: 60, pointsNum: 70, pointsDenom: 100 },
    ],
  },
} as const;

/** Weighted by points possible. Grade: (9 + 30) / (10 + 40) = 78 */
export const pointBased = {
  title: "Point based",
  desiredScore: 90,
  root: {
    name: "Root",
    weight: 100,
    childrenWeightMode: "point-based",
    children: [
      { name: "Quiz", weight: 10, pointsNum: 9, pointsDenom: 10 },
      { name: "Project", weight: 40, pointsNum: 30, pointsDenom: 40 },
    ],
  },
} as const;

/** Equal weights, drop the lowest one. Scores 50, 90, 80; the 50 is dropped. Grade: 85 */
export const dropLowest = {
  title: "Drop lowest",
  desiredScore: 90,
  root: {
    name: "Root",
    weight: 100,
    childrenWeightMode: "forced equal",
    dropCount: 1,
    children: [
      { name: "Quiz 1", weight: 1, pointsNum: 50, pointsDenom: 100 },
      { name: "Quiz 2", weight: 1, pointsNum: 90, pointsDenom: 100 },
      { name: "Quiz 3", weight: 1, pointsNum: 80, pointsDenom: 100 },
    ],
  },
} as const;

/** Drop lowest only considers graded items. Scores 50, 90, ungraded; the 50 is dropped. Grade: 90 */
export const dropWithUngraded = {
  title: "Drop with ungraded",
  desiredScore: 90,
  root: {
    name: "Root",
    weight: 100,
    childrenWeightMode: "forced equal",
    dropCount: 1,
    children: [
      { name: "Quiz 1", weight: 1, pointsNum: 50, pointsDenom: 100 },
      { name: "Quiz 2", weight: 1, pointsNum: 90, pointsDenom: 100 },
      { name: "Quiz 3", weight: 1, pointsNum: null, pointsDenom: 100 },
    ],
  },
} as const;

/** A bonus adds points without adding to the total weight. Grade: (100·80 + 5·100) / 100 = 85 */
export const bonus = {
  title: "Bonus",
  desiredScore: 90,
  root: {
    name: "Root",
    weight: 100,
    children: [
      { name: "Exam", weight: 100, pointsNum: 80, pointsDenom: 100 },
      { name: "Extra credit", weight: 5, isBonus: true, pointsNum: 100, pointsDenom: 100 },
    ],
  },
} as const;

/** Uncapped this would be (100·100 + 10·100) / 100 = 110; capped it's 100. */
export const capped = {
  title: "Capped",
  desiredScore: 90,
  root: {
    name: "Root",
    weight: 100,
    capped: true,
    children: [
      { name: "Exam", weight: 100, pointsNum: 100, pointsDenom: 100 },
      { name: "Extra credit", weight: 10, isBonus: true, pointsNum: 100, pointsDenom: 100 },
    ],
  },
} as const;

/** An item whose weight input was cleared (saved as null) counts for nothing. Grade: 90 */
export const clearedWeight = {
  title: "Cleared weight",
  desiredScore: 90,
  root: {
    name: "Root",
    weight: 100,
    children: [
      { name: "Cleared", weight: null, pointsNum: 50, pointsDenom: 100 },
      { name: "Kept", weight: 1, pointsNum: 90, pointsDenom: 100 },
    ],
  },
} as const;

/** The oldest format kept a leaf's score in `score` (out of 100) instead of pointsNum/pointsDenom. Grade: (70 + 90) / 2 = 80 */
export const legacyScoreField = {
  title: "Legacy score",
  desiredScore: 90,
  root: {
    name: "Root",
    weight: 100,
    children: [
      { name: "Old", weight: 1, score: 70 },
      { name: "New", weight: 1, pointsNum: 9, pointsDenom: 10 },
    ],
  },
} as const;

/** A group with a single item, next to an ungraded item. */
export const singleChildGroup = {
  title: "Single child",
  desiredScore: 90,
  root: {
    name: "Root",
    weight: 100,
    children: [
      {
        name: "Labs",
        weight: 40,
        childrenWeightMode: "customizable",
        children: [{ name: "Lab 1", weight: 1, pointsNum: 50, pointsDenom: 100 }],
      },
      { name: "Exam", weight: 60, pointsNum: null, pointsDenom: 100 },
    ],
  },
} as const;

/** One normal item and one bonus item. */
export const onlyOneNonBonus = {
  title: "One non-bonus",
  desiredScore: 90,
  root: {
    name: "Root",
    weight: 100,
    children: [
      {
        name: "Homework",
        weight: 1,
        childrenWeightMode: "customizable",
        children: [
          { name: "HW 1", weight: 1, pointsNum: 50, pointsDenom: 100 },
          { name: "HW bonus", weight: 1, isBonus: true, pointsNum: 100, pointsDenom: 100 },
        ],
      },
    ],
  },
} as const;

/** Equal weights: two quizzes at 50 and 90. Grade: 70 */
export const equalPair = {
  title: "Equal pair",
  desiredScore: 90,
  root: {
    name: "Root",
    weight: 100,
    childrenWeightMode: "forced equal",
    children: [
      { name: "Quiz 1", weight: 1, pointsNum: 50, pointsDenom: 100 },
      { name: "Quiz 2", weight: 1, pointsNum: 90, pointsDenom: 100 },
    ],
  },
} as const;
