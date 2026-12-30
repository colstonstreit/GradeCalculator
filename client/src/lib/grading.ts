import type { GradeNode, Group, Item } from "../types";

/** Assumed scores (in %) for ungraded items, by item name. Used by the What-if chart and the target calculation. */
export type Env = Record<string, number>;

/**
 * A node's score in %, or null if nothing in it is graded.
 * Items use their points; ungraded items use `env` if it has a score for them.
 * Groups take the weighted average of their scored children: dropped children are left out,
 * and bonus children add points without adding to the total weight.
 * With `doCap` off, no group in the tree stops at 100%.
 */
export function calculateScore(node: GradeNode, doCap = true, env: Env = {}): number | null {
  if (node.kind === "item") {
    if (node.earned !== null) return (node.earned / node.possible) * 100;
    return Object.hasOwn(env, node.name) ? env[node.name] : null;
  }

  const dropped = droppedIds(node, doCap, env);
  let totalWeight = 0;
  let totalPoints = 0;
  for (const child of node.children) {
    if (dropped.has(child.id)) continue;
    const score = calculateScore(child, doCap, env);
    if (score === null) continue;
    if (!child.isBonus) totalWeight += child.weight;
    totalPoints += child.weight * score;
  }
  if (totalWeight === 0) return null;

  const score = totalPoints / totalWeight;
  return doCap && node.capped ? Math.min(score, 100) : score;
}

/** The score to show for a node: only the node's own cap applies, so a capped group shows 100% but its parts show their real scores. */
export function displayScore(node: GradeNode): number | null {
  const raw = calculateScore(node, false);
  if (raw === null || node.kind === "item" || !node.capped) return raw;
  return Math.min(raw, 100);
}

/** The ids of the children a group leaves out of its average: its `dropCount` lowest-scoring graded, non-bonus children. */
export function droppedIds(group: Group, doCap = true, env: Env = {}): Set<number> {
  if (group.dropCount <= 0) return new Set();
  const scored = group.children
    .filter((child) => !child.isBonus && child.weight > 0)
    .map((child) => ({ id: child.id, score: calculateScore(child, doCap, env) }))
    .filter((c): c is { id: number; score: number } => c.score !== null)
    .sort((a, b) => a.score - b.score);
  return new Set(scored.slice(0, group.dropCount).map((c) => c.id));
}

/** Every item that counts toward the grade. Unnamed or zero-weight nodes, and everything inside them, don't count. */
function countedItems(node: GradeNode): Item[] {
  if (!node.name || node.weight === 0) return [];
  return node.kind === "item" ? [node] : node.children.flatMap(countedItems);
}

export function gradedItems(root: GradeNode): Item[] {
  return countedItems(root).filter((item) => item.earned !== null);
}

export function ungradedItems(root: GradeNode): Item[] {
  return countedItems(root).filter((item) => item.earned === null);
}

export function round(number: number, decimals = 2): number {
  return Math.round(number * 10 ** decimals) / 10 ** decimals;
}

export function floor(number: number, decimals = 2): number {
  return Math.floor(number * 10 ** decimals) / 10 ** decimals;
}

export type RequiredAverage =
  | { status: "needed"; value: number; count: number }
  | { status: "secured"; count: number }
  | { status: "unreachable"; count: number }
  | { status: "none-left"; count: 0 };

/**
 * The single score (in %) that, if earned on every ungraded item, brings the course to `target`.
 * Uses the same env mechanism as the What-if chart, so drops, caps and bonuses are respected.
 */
export function requiredAverage(root: Group, target: number | null): RequiredAverage | null {
  if (target === null) return null;
  const names = [...new Set(ungradedItems(root).map((item) => item.name))];
  if (names.length === 0) return { status: "none-left", count: 0 };

  const count = names.length;
  const scoreWith = (value: number) => calculateScore(root, true, Object.fromEntries(names.map((name) => [name, value]))) ?? 0;

  if (scoreWith(0) >= target) return { status: "secured", count };
  if (scoreWith(100) < target) return { status: "unreachable", count };

  // Binary search for the lowest score that reaches the target
  let low = 0;
  let high = 100;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (scoreWith(mid) >= target) high = mid;
    else low = mid;
  }
  return { status: "needed", value: high, count };
}

/** A needed score rounded up to one decimal, so reaching the shown number always reaches the target. */
export function formatNeeded(value: number): string {
  return (Math.ceil(value * 10 - 1e-9) / 10).toFixed(1);
}

export interface Contribution {
  name: string;
  points: number;
  isBonus: boolean;
}

/**
 * How many of the current grade's points each top-level category contributes.
 * The points sum to the (uncapped) current grade; `lost` is what's left of 100.
 */
export function categoryContributions(root: Group): { parts: Contribution[]; total: number; lost: number } {
  const dropped = droppedIds(root);
  const scored = root.children
    .filter((child) => !dropped.has(child.id) && child.name && child.weight > 0)
    .map((child) => ({ child, score: calculateScore(child) }))
    .filter((c): c is { child: GradeNode; score: number } => c.score !== null);

  const totalWeight = scored.reduce((sum, { child }) => sum + (child.isBonus ? 0 : child.weight), 0);
  if (totalWeight === 0) return { parts: [], total: 0, lost: 100 };

  const parts = scored.map(({ child, score }) => ({
    name: child.name,
    points: (child.weight * score) / totalWeight,
    isBonus: child.isBonus,
  }));
  const total = parts.reduce((sum, p) => sum + p.points, 0);
  return { parts, total, lost: Math.max(0, 100 - total) };
}
