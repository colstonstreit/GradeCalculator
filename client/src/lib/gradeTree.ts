/**
 * Editing a course's grade tree. Every function returns a new root and leaves the old one untouched,
 * so the results can go straight into React state.
 */
import type { GradeNode, Group, Item, WeightMode } from "../types";
import { freeName, nameKey } from "../../../common/names";
import { groupToItem, itemToGroup, newItem } from "./nodes";

/** A node's location: the child indexes to follow from the root. The root itself is []. */
export type Path = number[];

export function getAt(root: Group, path: Path): GradeNode | undefined {
  let node: GradeNode | undefined = root;
  for (const idx of path) {
    node = node?.kind === "group" ? node.children[idx] : undefined;
  }
  return node;
}

export function getGroupAt(root: Group, path: Path): Group | undefined {
  const node = getAt(root, path);
  return node?.kind === "group" ? node : undefined;
}

export function parentPath(path: Path): Path {
  return path.slice(0, -1);
}

export function samePath(a: Path | null, b: Path | null): boolean {
  return !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);
}

/** The weighting mode that governs a node: its parent's. */
export function modeOf(root: Group, path: Path): WeightMode {
  if (path.length === 0) return "custom";
  return getGroupAt(root, parentPath(path))?.weightMode ?? "custom";
}

/** Whether a node's weight is set by its parent's mode rather than by the user. */
export function isWeightLocked(root: Group, path: Path): boolean {
  const node = getAt(root, path);
  if (!node) return true;
  const mode = modeOf(root, path);
  return (mode === "points" && node.kind === "item") || (mode === "equal" && !node.isBonus);
}

/** Replaces the node at `path` with `fn(node)`. */
export function updateAt(root: Group, path: Path, fn: (node: GradeNode) => GradeNode): Group {
  const updated = updateNode(root, path, fn);
  if (updated.kind !== "group") throw new Error("The course root must stay a group.");
  return updated;
}

function updateNode(node: GradeNode, path: Path, fn: (node: GradeNode) => GradeNode): GradeNode {
  if (path.length === 0) return fn(node);
  if (node.kind !== "group") throw new Error("That path doesn't exist.");
  const [idx, ...rest] = path;
  return { ...node, children: node.children.with(idx, updateNode(node.children[idx], rest, fn)) };
}

type CommonFields = Partial<Pick<GradeNode, "name" | "weight" | "isBonus">>;
type GroupFields = Partial<Pick<Group, "children" | "weightMode" | "dropCount" | "capped">>;

/** Sets fields every node has. */
export function setFields(root: Group, path: Path, fields: CommonFields): Group {
  return updateAt(root, path, (node) => ({ ...node, ...fields }));
}

/** Sets group-only fields. Does nothing if the node is an item. */
export function setGroupFields(root: Group, path: Path, fields: GroupFields): Group {
  return updateAt(root, path, (node) => (node.kind === "group" ? { ...node, ...fields } : node));
}

/** Sets an item's points earned. Does nothing if the node is a group. */
export function setEarned(root: Group, path: Path, earned: number | null): Group {
  return updateAt(root, path, (node) => (node.kind === "item" ? { ...node, earned } : node));
}

/** Sets an item's points possible, which must be above 0. In a point-based group, the weight follows. */
export function setPossible(root: Group, path: Path, possible: number): Group {
  if (possible <= 0) return root;
  const followWeight = modeOf(root, path) === "points";
  return updateAt(root, path, (node) =>
    node.kind === "item" ? { ...node, possible, weight: followWeight ? possible : node.weight } : node
  );
}

// ---- Names (the rule is explained in common/names.ts) ----

/** The name keys in use inside `group`, leaving out blank ones and the node with id `exceptId`. */
function nameKeys(group: Group, exceptId?: number): Set<string> {
  const keys = new Set<string>();
  function walk(node: GradeNode) {
    if (node.id !== exceptId && nameKey(node.name)) keys.add(nameKey(node.name));
    if (node.kind === "group") node.children.forEach(walk);
  }
  group.children.forEach(walk);
  return keys;
}

/** Why the node at `path` can't be called `name`, or null if it can. */
export function nameProblem(root: Group, path: Path, name: string): string | null {
  const node = getAt(root, path);
  if (!node || path.length === 0) return null;
  return nameKeys(root, node.id).has(nameKey(name)) ? `"${name.trim()}" is already used in this course.` : null;
}

/** `count` unused names for new items: "Quiz 1", "Quiz 2" and so on, numbered from `start` and skipping any in use. */
export function newItemNames(root: Group, prefix: string, count: number, start = 1): string[] {
  const taken = nameKeys(root);
  const names: string[] = [];
  for (let n = start; names.length < count; n++) {
    const name = `${prefix} ${n}`;
    if (!taken.has(nameKey(name))) names.push(name);
  }
  return names;
}

/** `name`, with a number if it's in use. */
export function unusedName(root: Group, name: string): string {
  return freeName(name, nameKeys(root));
}

/** A copy of a loaded tree with repeated names numbered. The first of each, from the top of the table, keeps its name. */
export function withUniqueNames(root: Group): Group {
  // Starts with every original name, so a new number never clashes with a name further on
  const taken = nameKeys(root);
  const seen = new Set<string>();

  function fix<T extends GradeNode>(node: T): T {
    const name = seen.has(nameKey(node.name)) ? freeName(node.name, taken) : node.name;
    seen.add(nameKey(name));
    taken.add(nameKey(name));
    return { ...node, name };
  }
  function fixChildren(group: Group): Group {
    return { ...group, children: group.children.map((child) => (child.kind === "group" ? fixChildren(fix(child)) : fix(child))) };
  }
  return fixChildren(root);
}

// ---- Adding, moving and deleting ----

/** Why the node at `path` can't be deleted, or null if it can. */
export function deleteProblem(root: Group, path: Path): string | null {
  if (path.length === 0) return "The course itself can't be deleted here.";
  const pPath = parentPath(path);
  const parent = getGroupAt(root, pPath);
  const node = getAt(root, path);
  if (!parent || !node) return "That item no longer exists.";
  if (parent.children.length === 1) {
    // Deleting a category's last child is fine (the category turns back into an item), but not the course's
    return pPath.length === 0 ? "A course needs at least one category." : null;
  }
  // Every group needs something that isn't bonus, or there's nothing for the bonus to add to
  const nonBonus = parent.children.filter((child) => !child.isBonus);
  if (nonBonus.length === 1 && nonBonus[0] === node) {
    return `${parent.name || "This category"} needs at least one item that isn't bonus.`;
  }
  return null;
}

/** Deletes the node at `path`. Does nothing if `deleteProblem` gives a reason not to. */
export function deleteNode(root: Group, path: Path): Group {
  const parent = getGroupAt(root, parentPath(path));
  if (!parent || deleteProblem(root, path) !== null) return root;
  const pPath = parentPath(path);

  if (parent.children.length === 1) {
    // Removing the last child turns the parent back into an ungraded item
    const weight = modeOf(root, pPath) === "points" ? 100 : parent.weight;
    return updateAt(root, pPath, () => groupToItem(parent, weight));
  }
  return setGroupFields(root, pPath, { children: parent.children.toSpliced(path[path.length - 1], 1) });
}

/** A new, ungraded item weighted to suit its parent's mode. */
function freshItem(mode: WeightMode, name = ""): Item {
  return newItem({ name, weight: mode === "points" ? 100 : 1 });
}

/** Adds a new item right after the node at `path`. */
export function insertAfter(root: Group, path: Path, name = ""): { root: Group; path: Path } {
  const pPath = parentPath(path);
  const idx = path[path.length - 1];
  const parent = getGroupAt(root, pPath);
  if (!parent) throw new Error("That path doesn't exist.");
  const item = freshItem(parent.weightMode, name);
  return {
    root: setGroupFields(root, pPath, { children: parent.children.toSpliced(idx + 1, 0, item) }),
    path: [...pPath, idx + 1],
  };
}

/** Adds nodes to the end of a group, turning an item into a group first if needed. Returns the path of the first one added. */
export function appendChildren(root: Group, path: Path, additions: GradeNode[]): { root: Group; path: Path } {
  const node = getAt(root, path);
  if (!node) throw new Error("That path doesn't exist.");
  const existing = node.kind === "group" ? node.children : [];
  const updated = node.kind === "group" ? { ...node, children: [...existing, ...additions] } : itemToGroup(node, additions);
  return { root: updateAt(root, path, () => updated), path: [...path, existing.length] };
}

/** Adds new items with the given names (see `newItemNames`) to the end of a group (or turns an item into a group holding them). */
export function addItems(root: Group, path: Path, names: string[]): { root: Group; path: Path } {
  const node = getAt(root, path);
  const mode = node?.kind === "group" ? node.weightMode : "custom";
  return appendChildren(
    root,
    path,
    names.map((name) => freshItem(mode, name))
  );
}

export function moveNode(root: Group, path: Path, dir: -1 | 1): { root: Group; path: Path } | null {
  const pPath = parentPath(path);
  const idx = path[path.length - 1];
  const siblings = getGroupAt(root, pPath)?.children;
  if (!siblings || idx + dir < 0 || idx + dir >= siblings.length) return null;
  return {
    root: setGroupFields(root, pPath, { children: siblings.with(idx, siblings[idx + dir]).with(idx + dir, siblings[idx]) }),
    path: [...pPath, idx + dir],
  };
}

/** Changes how a group weights its children, resetting their weights to match. Dropping is only kept in "equal" mode. */
export function setWeightMode(root: Group, path: Path, mode: WeightMode): Group {
  return updateAt(root, path, (node) => {
    if (node.kind !== "group") return node;
    switch (mode) {
      case "custom":
        return { ...node, weightMode: mode, dropCount: 0 };
      case "equal":
        return { ...node, weightMode: mode, children: node.children.map((c) => (c.isBonus ? c : { ...c, weight: 1 })) };
      case "points":
        return {
          ...node,
          weightMode: mode,
          dropCount: 0,
          children: node.children.map((c) => (c.kind === "item" ? { ...c, weight: c.possible } : c)),
        };
    }
  });
}

/** A copy of the tree with every item ungraded, e.g. to share a course as a template. */
export function withoutScores(root: Group): Group {
  const clear = (node: GradeNode): GradeNode =>
    node.kind === "item" ? { ...node, earned: null } : { ...node, children: node.children.map(clear) };
  return { ...root, children: root.children.map(clear) };
}

/** Turns bonus on or off. Turning it off restores the weight the parent's mode calls for. */
export function toggleBonus(root: Group, path: Path): Group {
  const node = getAt(root, path);
  if (!node) return root;
  if (!node.isBonus) return setFields(root, path, { isBonus: true });
  const mode = modeOf(root, path);
  let weight = node.weight;
  if (mode === "equal") weight = 1;
  else if (mode === "points" && node.kind === "item") weight = node.possible;
  return setFields(root, path, { isBonus: false, weight });
}
