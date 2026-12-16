import type { Category } from "../types";

let lastID = 1;
export function newID(): number {
  return lastID++;
}

export function newCategory(
  initial: Category = {
    name: "",
    weight: 1,
    pointsNum: null,
    pointsDenom: 100,
  }
): Category {
  const id = newID();
  return {
    ...initial,
    id: id,
  };
}

export function calculateScore(
  categoryObj: Category,
  doCap: boolean = true,
  env: Record<string, number> = {}
): number | null {
  function calculateScoreHelper(obj: Category, doCap: boolean, env: Record<string, number>): number | null {
    const pointsNum = obj.pointsNum ?? obj.score ?? null;
    const pointsDenom = obj.pointsDenom ?? 100;

    const score = pointsNum !== null ? (pointsNum / pointsDenom) * 100 : null;

    // If leaf node, just return score
    if (obj.children === undefined) {
      if (score === null && obj.name in env) {
        return env[obj.name];
      }
      return score;
    }

    // Otherwise, must compute score from children
    let totalWeight = 0;
    let totalSum = 0;

    const children =
      obj.dropCount !== undefined && obj.dropCount > 0
        ? markChildrenToBeDropped(obj.children, obj.dropCount, doCap, env).filter((c) => !c.isDropped)
        : obj.children;

    for (const child of children) {
      const score = calculateScoreHelper(child, doCap, env);
      if (score !== null) {
        // A null weight counts as 0 here, as it always has in plain JS
        if (!child.isBonus) {
          totalWeight += child.weight as number;
        }
        totalSum += (child.weight as number) * score;
      }
    }
    if (totalWeight === 0) return null;

    const computedScore = totalSum / totalWeight;
    if (obj.capped && computedScore > 100 && doCap) return 100;
    return computedScore;
  }

  const rawScore = calculateScoreHelper(categoryObj, doCap, env);
  if (rawScore === null) return null;
  if (categoryObj.capped && rawScore > 100 && doCap) return 100;
  return rawScore;
}

export function addIDs(categoryObj: Category): Category {
  if (categoryObj.id === undefined) {
    categoryObj.id = newID();
  }
  if (categoryObj.children !== undefined) {
    categoryObj.children = categoryObj.children.map((child) => addIDs(child));
  }
  return categoryObj;
}

export function cleanUpBeforeSaving(categoryObj: Category): Category {
  delete categoryObj.id;
  if (categoryObj.children === undefined) {
    delete categoryObj.capped;
    delete categoryObj.dropCount;
    delete categoryObj.childrenWeightMode;
    if (categoryObj.pointsDenom === undefined) categoryObj.pointsDenom = 100;
    categoryObj.pointsNum ??= categoryObj.score ?? null;
    delete categoryObj.score;
  } else {
    delete categoryObj.pointsNum;
    delete categoryObj.pointsDenom;
    delete categoryObj.score;
    categoryObj.children = categoryObj.children.map((child) => cleanUpBeforeSaving(child));
  }
  delete categoryObj.isDropped;

  return categoryObj;
}

export function markChildrenToBeDropped(
  childrenArray: Category[],
  numToDrop: number,
  doCap: boolean = true,
  env: Record<string, number> = {}
): Category[] {
  const scored = childrenArray
    .map((c, idx) => ({ ...c, score: calculateScore(c, doCap, env), idx }))
    .filter((c) => !c.isBonus && c.weight !== null && c.score !== null);

  const sorted = scored.sort((left, right) => (left.score as number) - (right.score as number));
  const idxsToDrop = sorted.filter((_c, idx) => idx < numToDrop).map((c) => c.idx);

  return childrenArray.map((c, idx) => ({ ...c, isDropped: idxsToDrop.includes(idx) }));
}

export function extractUnknowns(data: Category): Category[] {
  if (!data.name || !data.weight) return [];
  if (data.children === undefined) return data.pointsNum === null ? [data] : [];
  return data.children.reduce<Category[]>((total, child) => [...total, ...extractUnknowns(child)], []);
}

export function extractKnowns(data: Category): Category[] {
  if (!data.name || !data.weight) return [];
  if (data.children === undefined) return data.pointsNum !== null ? [data] : [];
  return data.children.reduce<Category[]>((total, child) => [...total, ...extractKnowns(child)], []);
}

export function round(number: number, decimals: number = 2): number {
  return Math.round(number * 10 ** decimals) / 10 ** decimals;
}

export function floor(number: number, decimals: number = 2): number {
  return Math.floor(number * 10 ** decimals) / 10 ** decimals;
}

export type RequiredAverage =
  | { status: "needed"; value: number; count: number }
  | { status: "secured"; count: number }
  | { status: "unreachable"; count: number }
  | { status: "none-left"; count: 0 };

/**
 * The single score (in %) that, if earned on every ungraded item, brings the course to `target`.
 * Uses the same env mechanism as the What-If chart, so drops, caps and bonuses are respected.
 */
export function requiredAverage(root: Category, target: number | null): RequiredAverage | null {
  if (target === null || isNaN(target)) return null;
  const unknownNames = [...new Set(extractUnknowns(root).map((u) => u.name))];
  if (unknownNames.length === 0) return { status: "none-left", count: 0 };

  const count = unknownNames.length;
  const scoreWith = (v: number) =>
    calculateScore(root, true, Object.fromEntries(unknownNames.map((name) => [name, v]))) ?? 0;

  if (scoreWith(0) >= target) return { status: "secured", count };
  if (scoreWith(100) < target) return { status: "unreachable", count };

  let low = 0;
  let high = 100;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (scoreWith(mid) >= target) high = mid;
    else low = mid;
  }
  return { status: "needed", value: high, count };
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
export function categoryContributions(root: Category): { parts: Contribution[]; total: number; lost: number } {
  const children = root.children ?? [];
  const marked =
    root.dropCount !== undefined && root.dropCount > 0 ? markChildrenToBeDropped(children, root.dropCount) : children;

  const scored = marked
    .filter((c) => !c.isDropped && c.name && c.weight)
    .map((c) => ({ child: c, score: calculateScore(c, true) }))
    .filter((c): c is { child: Category; score: number } => c.score !== null);

  const totalWeight = scored.reduce((sum, { child }) => sum + (child.isBonus ? 0 : (child.weight as number)), 0);
  if (totalWeight === 0) return { parts: [], total: 0, lost: 100 };

  const parts = scored.map(({ child, score }) => ({
    name: child.name,
    points: ((child.weight as number) * score) / totalWeight,
    isBonus: !!child.isBonus,
  }));
  const total = parts.reduce((sum, p) => sum + p.points, 0);
  return { parts, total, lost: Math.max(0, 100 - total) };
}
