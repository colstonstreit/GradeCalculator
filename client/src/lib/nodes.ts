import type { GradeNode, Group, Item } from "../types";

let lastId = 0;

/** A fresh id, unique for this page load. */
export function newId(): number {
  return ++lastId;
}

type NodeFields<T extends GradeNode> = Partial<Omit<T, "kind" | "id">>;

export function newItem(fields: NodeFields<Item> = {}): Item {
  return { kind: "item", id: newId(), name: "", weight: 1, isBonus: false, earned: null, possible: 100, ...fields };
}

export function newGroup(fields: NodeFields<Group> = {}): Group {
  return {
    kind: "group",
    id: newId(),
    name: "",
    weight: 1,
    isBonus: false,
    children: [],
    weightMode: "custom",
    dropCount: 0,
    capped: false,
    ...fields,
  };
}

/** Turns an item into a group holding `children`. It keeps its id, name, weight and bonus setting. */
export function itemToGroup({ id, name, weight, isBonus }: Item, children: GradeNode[]): Group {
  return { ...newGroup({ name, weight, isBonus, children }), id };
}

/** Turns a group into an ungraded item. It keeps its id, name and bonus setting. */
export function groupToItem({ id, name, isBonus }: Group, weight: number): Item {
  return { ...newItem({ name, weight, isBonus }), id };
}
