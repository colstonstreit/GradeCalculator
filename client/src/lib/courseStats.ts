import type { Course } from "../types";
import { calculateScore, extractKnowns, extractUnknowns, floor } from "./scoreUtil";

export interface CourseStats {
  score: number | null;
  graded: number;
  total: number;
  /** "good" = at or above target, "warn" = below, "none" = nothing graded yet */
  tone: "good" | "warn" | "none";
  label: string;
}

export function courseStats(course: Course): CourseStats {
  const graded = extractKnowns(course.root).length;
  const total = graded + extractUnknowns(course.root).length;
  const score = graded > 0 ? calculateScore(course.root) : null;
  let tone: CourseStats["tone"] = "none";
  if (score !== null) tone = course.desiredScore === null || score >= course.desiredScore ? "good" : "warn";
  return { score, graded, total, tone, label: score === null ? "N/A" : floor(score, 1).toFixed(1) };
}

export const toneChipClass = { good: "chip chipGood", warn: "chip chipWarn", none: "chip chipNone" } as const;
