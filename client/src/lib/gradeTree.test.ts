import { describe, expect, it } from "vitest";
import type { GradeNode } from "../types";
import { calculateScore, ungradedItems } from "./grading";
import {
  deleteNode,
  deleteProblem,
  getAt,
  moveNode,
  nameProblem,
  newItemNames,
  setPossible,
  setWeightMode,
  toggleBonus,
} from "./gradeTree";
import * as fx from "./testFixtures";
import { load } from "./testFixtures";

const childNames = (node: GradeNode | undefined) => (node?.kind === "group" ? node.children.map((c) => c.name) : []);

describe("deleteNode", () => {
  it("removes an item", () => {
    const root = load(fx.customWeights);
    expect(deleteProblem(root, [1])).toBeNull();
    expect(childNames(deleteNode(root, [1]))).toEqual(["Homework", "Final"]);
  });

  it("turns a group back into an ungraded item when its last item is deleted", () => {
    const root = deleteNode(load(fx.singleChildGroup), [0, 0]);
    expect(ungradedItems(root).map((n) => n.name)).toEqual(["Labs", "Exam"]);
    expect(getAt(root, [0])?.weight).toBe(40);
  });

  it("refuses to delete the only non-bonus item in a group", () => {
    const root = load(fx.onlyOneNonBonus);
    expect(deleteProblem(root, [0, 0])).toMatch(/isn't bonus/);
    expect(deleteNode(root, [0, 0])).toBe(root);
  });

  it("refuses to delete the course's last category", () => {
    const root = load(fx.onlyOneNonBonus);
    expect(deleteProblem(root, [0])).toMatch(/at least one category/);
    expect(deleteNode(root, [0])).toBe(root);
  });
});

describe("moveNode", () => {
  it("swaps with a neighbour and returns the new path", () => {
    const result = moveNode(load(fx.customWeights), [0], 1);
    expect(result?.path).toEqual([1]);
    expect(childNames(result?.root)).toEqual(["Midterm", "Homework", "Final"]);
  });

  it("does nothing past either end", () => {
    expect(moveNode(load(fx.customWeights), [0], -1)).toBeNull();
    expect(moveNode(load(fx.customWeights), [2], 1)).toBeNull();
  });
});

describe("setWeightMode", () => {
  it("resets weights to equal, then back to points possible", () => {
    const equal = setWeightMode(load(fx.pointBased), [], "equal");
    expect(calculateScore(equal)).toBeCloseTo(82.5, 6); // (90 + 75) / 2
    expect(calculateScore(setWeightMode(equal, [], "points"))).toBeCloseTo(78, 6);
  });
});

describe("toggleBonus", () => {
  it("makes an item bonus, and restores its equal weight when undone", () => {
    const asBonus = toggleBonus(load(fx.equalPair), [1]);
    expect(calculateScore(asBonus)).toBeCloseTo(140, 6); // 50 + 90 bonus
    expect(calculateScore(toggleBonus(asBonus, [1]))).toBeCloseTo(70, 6);
  });

  it("restores the points-possible weight in a point-based group", () => {
    const asBonus = toggleBonus(load(fx.pointBased), [0]);
    expect(getAt(toggleBonus(asBonus, [0]), [0])?.weight).toBe(10);
  });
});

describe("setPossible", () => {
  it("keeps the weight equal to points possible in a point-based group", () => {
    const root = setPossible(load(fx.pointBased), [1], 50);
    expect(getAt(root, [1])?.weight).toBe(50);
    expect(calculateScore(root)).toBeCloseTo(65, 6); // (9 + 30) / (10 + 50)
  });
});

describe("nameProblem", () => {
  const root = load(fx.nested); // Homework (HW 1, HW 2) and Exam

  it("refuses a name used anywhere else in the course, by an item or a category", () => {
    expect(nameProblem(root, [0, 0], "HW 2")).toBe('"HW 2" is already used in this course.');
    expect(nameProblem(root, [0, 0], " exam ")).toBe('"exam" is already used in this course.');
    expect(nameProblem(root, [1], "Homework")).not.toBeNull();
    expect(nameProblem(root, [0], "HW 1")).not.toBeNull();
  });

  it("allows a node's own name, a new one, and blank", () => {
    expect(nameProblem(root, [0, 0], "hw 1")).toBeNull();
    expect(nameProblem(root, [0, 0], "HW 10")).toBeNull();
    expect(nameProblem(load({ ...fx.nested, root: { ...fx.nested.root, children: [{ name: "" }, { name: "A" }] } }), [1], "")).toBeNull();
  });
});

describe("newItemNames", () => {
  it("skips names in use", () => {
    expect(newItemNames(load(fx.nested), "hw", 2)).toEqual(["hw 3", "hw 4"]);
    expect(newItemNames(load(fx.nested), "Quiz", 2, 3)).toEqual(["Quiz 3", "Quiz 4"]);
  });
});
