import type { Category, ChildrenWeightMode } from "../types";
import { newCategory } from "./scoreUtil";
import * as ArrayUtil from "./arrayUtil";

/** A node's location: the child indexes to follow from the root. The root itself is []. */
export type Path = number[];

export const WeightModes = Object.freeze({
  FORCED_EQUAL: "forced equal",
  CUSTOMIZABLE: "customizable",
  POINT_BASED: "point-based",
} as const satisfies Record<string, ChildrenWeightMode>);

/** Deepest level a node may sit at (root children are depth 0). Matches the old 4-colour limit. */
export const MAX_DEPTH = 3;

export type EditResult = { root: Category; error?: undefined } | { root?: undefined; error: string };

export function getAt(root: Category, path: Path): Category | undefined {
  let node: Category | undefined = root;
  for (const idx of path) {
    node = node?.children?.[idx];
  }
  return node;
}

export function parentPath(path: Path): Path {
  return path.slice(0, -1);
}

export function samePath(a: Path | null, b: Path | null): boolean {
  return !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);
}

/** The weighting mode that governs a node: its parent's childrenWeightMode. */
export function modeOf(root: Category, path: Path): ChildrenWeightMode {
  if (path.length === 0) return WeightModes.CUSTOMIZABLE;
  return getAt(root, parentPath(path))?.childrenWeightMode ?? WeightModes.CUSTOMIZABLE;
}

/** Whether a node's weight is fixed by its parent's mode (same rule the old table used). */
export function isWeightLocked(root: Category, path: Path): boolean {
  const node = getAt(root, path);
  if (!node) return true;
  const mode = modeOf(root, path);
  return (
    (mode === WeightModes.POINT_BASED && node.children === undefined) ||
    (mode === WeightModes.FORCED_EQUAL && !node.isBonus)
  );
}

export function updateAt(root: Category, path: Path, fn: (node: Category) => Category): Category {
  if (path.length === 0) return fn(root);
  const [idx, ...rest] = path;
  const children = root.children!;
  return { ...root, children: ArrayUtil.replaceInArray(children, idx, updateAt(children[idx], rest, fn)) };
}

export function setFields(root: Category, path: Path, fields: Partial<Category>): Category {
  return updateAt(root, path, (node) => ({ ...node, ...fields }));
}

export function deleteNode(root: Category, path: Path): EditResult {
  if (path.length === 0) return { error: "The course itself can't be deleted here." };
  const pPath = parentPath(path);
  const idx = path[path.length - 1];
  const parent = getAt(root, pPath)!;
  const children = parent.children!;

  if (children.length === 1) {
    if (pPath.length === 0) return { error: "A course needs at least one category." };
    // Removing the last child turns the parent back into a plain item
    const parentMode = modeOf(root, pPath);
    return {
      root: setFields(root, pPath, {
        pointsNum: null,
        pointsDenom: 100,
        children: undefined,
        dropCount: undefined,
        weight: parentMode === WeightModes.POINT_BASED ? 100 : parent.weight,
      }),
    };
  }

  const nonBonus1 = children.findIndex((child) => !child.isBonus);
  const nonBonus2 = children.findLastIndex((child) => !child.isBonus);
  if (nonBonus1 === nonBonus2 && nonBonus2 === idx) {
    return { error: `You can't delete the only non-bonus item in ${parent.name || "this category"}.` };
  }
  return { root: setFields(root, pPath, { children: ArrayUtil.deleteFromArray(children, idx) }) };
}

/** A fresh item sized for the parent's weighting mode. */
function freshChild(mode: ChildrenWeightMode, name = ""): Category {
  const child = newCategory();
  child.name = name;
  if (mode === WeightModes.POINT_BASED) child.weight = child.pointsDenom ?? 100;
  return child;
}

export function insertAfter(root: Category, path: Path, name = ""): { root: Category; path: Path } {
  const pPath = parentPath(path);
  const idx = path[path.length - 1];
  const parent = getAt(root, pPath)!;
  const child = freshChild(parent.childrenWeightMode ?? WeightModes.CUSTOMIZABLE, name);
  return {
    root: setFields(root, pPath, { children: ArrayUtil.addToArray(parent.children!, idx, child) }),
    path: [...pPath, idx + 1],
  };
}

/** Append children to a node (turning an item into a category if needed). */
export function addChildren(root: Category, path: Path, names: string[]): { root: Category; path: Path } {
  const node = getAt(root, path)!;
  const mode = node.childrenWeightMode ?? WeightModes.CUSTOMIZABLE;
  const additions = names.map((name) => freshChild(mode, name));
  const existing = node.children ?? [];
  return {
    root: setFields(root, path, { score: undefined, children: [...existing, ...additions] }),
    path: [...path, existing.length],
  };
}

export function moveNode(root: Category, path: Path, dir: -1 | 1): { root: Category; path: Path } | null {
  const pPath = parentPath(path);
  const idx = path[path.length - 1];
  const siblings = getAt(root, pPath)?.children;
  if (!siblings || idx + dir < 0 || idx + dir >= siblings.length) return null;
  return {
    root: setFields(root, pPath, { children: ArrayUtil.swapInArray(siblings, idx, idx + dir) }),
    path: [...pPath, idx + dir],
  };
}

export function setWeightMode(root: Category, path: Path, mode: ChildrenWeightMode): Category {
  return updateAt(root, path, (node) => {
    const children = node.children ?? [];
    switch (mode) {
      case WeightModes.CUSTOMIZABLE:
        return { ...node, childrenWeightMode: mode, dropCount: undefined };
      case WeightModes.FORCED_EQUAL:
        return { ...node, childrenWeightMode: mode, children: children.map((c) => (c.isBonus ? c : { ...c, weight: 1 })) };
      case WeightModes.POINT_BASED:
        return {
          ...node,
          childrenWeightMode: mode,
          children: children.map((c) => ({ ...c, weight: c.pointsDenom ?? c.weight })),
        };
      default:
        return node;
    }
  });
}

export function toggleBonus(root: Category, path: Path): Category {
  const node = getAt(root, path)!;
  if (!node.isBonus) return setFields(root, path, { isBonus: true });
  const mode = modeOf(root, path);
  let weight = node.weight;
  if (mode === WeightModes.FORCED_EQUAL) weight = 1;
  else if (mode === WeightModes.POINT_BASED) weight = node.pointsDenom ?? 100;
  return setFields(root, path, { isBonus: false, weight });
}

export function setPointsDenom(root: Category, path: Path, value: number | null): Category {
  const denom = value !== null && value <= 0 ? 100 : value;
  if (modeOf(root, path) === WeightModes.POINT_BASED) {
    return setFields(root, path, { pointsDenom: denom, weight: denom });
  }
  return setFields(root, path, { pointsDenom: denom });
}

/** Depth-first list of every node with its path and depth (root excluded). */
export function flatten(root: Category, collapsed: Set<number> = new Set()): { node: Category; path: Path; depth: number }[] {
  const out: { node: Category; path: Path; depth: number }[] = [];
  function walk(node: Category, path: Path, depth: number) {
    (node.children ?? []).forEach((child, idx) => {
      const childPath = [...path, idx];
      out.push({ node: child, path: childPath, depth });
      if (child.children && !(child.id !== undefined && collapsed.has(child.id))) {
        walk(child, childPath, depth + 1);
      }
    });
  }
  walk(root, [], 0);
  return out;
}
