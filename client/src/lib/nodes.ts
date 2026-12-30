import type { GradeNode, Group, Item } from "../types";

let lastId = 0;

/** A fresh id, different from every id given out or reserved since the page loaded. */
function newId(): number {
  return ++lastId;
}

/** Keeps `newId` from giving out an id that a loaded course already uses. */
export function reserveId(id: number) {
  lastId = Math.max(lastId, id);
}

/** Without an `id`, the node gets a fresh one. */
type NodeFields<T extends GradeNode> = Partial<Omit<T, "kind">>;

export function newItem(fields: NodeFields<Item> = {}): Item {
  return { kind: "item", name: "", weight: 1, isBonus: false, earned: null, possible: 100, ...fields, id: fields.id ?? newId() };
}

export function newGroup(fields: NodeFields<Group> = {}): Group {
  return {
    kind: "group",
    name: "",
    weight: 1,
    isBonus: false,
    children: [],
    weightMode: "custom",
    dropCount: 0,
    capped: false,
    ...fields,
    id: fields.id ?? newId(),
  };
}

/** Turns an item into a group holding `children`. It keeps its id, name, weight and bonus setting. */
export function itemToGroup({ id, name, weight, isBonus }: Item, children: GradeNode[]): Group {
  return newGroup({ id, name, weight, isBonus, children });
}

/** Turns a group into an ungraded item. It keeps its id, name and bonus setting. */
export function groupToItem({ id, name, isBonus }: Group, weight: number): Item {
  return newItem({ id, name, weight, isBonus });
}
