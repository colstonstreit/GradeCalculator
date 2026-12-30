import { describe, expect, it } from "vitest";
import { calculateScore, categoryContributions, gradedItems, ungradedItems, requiredAverage } from "./grading";
import * as fx from "./testFixtures";
import { load } from "./testFixtures";

describe("calculateScore", () => {
  it("averages by custom weights, ignoring ungraded items", () => {
    expect(calculateScore(load(fx.customWeights))).toBeCloseTo(86.667, 3);
  });

  it("averages nested groups first", () => {
    expect(calculateScore(load(fx.nested))).toBeCloseTo(76, 6);
  });

  it("weights point-based groups by points possible", () => {
    expect(calculateScore(load(fx.pointBased))).toBeCloseTo(78, 6);
  });

  it("drops the lowest scores", () => {
    expect(calculateScore(load(fx.dropLowest))).toBeCloseTo(85, 6);
  });

  it("only drops graded items", () => {
    expect(calculateScore(load(fx.dropWithUngraded))).toBeCloseTo(90, 6);
  });

  it("adds bonus items on top without raising the total weight", () => {
    expect(calculateScore(load(fx.bonus))).toBeCloseTo(85, 6);
  });

  it("caps at 100 only when asked to", () => {
    expect(calculateScore(load(fx.capped))).toBe(100);
    expect(calculateScore(load(fx.capped), false)).toBeCloseTo(110, 6);
  });

  it("gives a cleared weight no influence", () => {
    expect(calculateScore(load(fx.clearedWeight))).toBeCloseTo(90, 6);
  });

  it("reads the old `score` field", () => {
    expect(calculateScore(load(fx.legacyScoreField))).toBeCloseTo(80, 6);
  });

  it("is null when nothing is graded", () => {
    const onlyFinal = { ...fx.customWeights, root: { ...fx.customWeights.root, children: [fx.customWeights.root.children[2]] } };
    expect(calculateScore(load(onlyFinal))).toBeNull();
  });

  it("uses env values for ungraded items", () => {
    // Final at 100: (50·90 + 25·80 + 25·100) / 100 = 90
    const root = load(fx.customWeights);
    expect(calculateScore(root, true, new Map([[root.children[2].id, 100]]))).toBeCloseTo(90, 6);
  });
});

describe("gradedItems / ungradedItems", () => {
  it("splits graded and ungraded items, skipping zero-weight ones", () => {
    const root = load(fx.customWeights);
    expect(gradedItems(root).map((n) => n.name)).toEqual(["Homework", "Midterm"]);
    expect(ungradedItems(root).map((n) => n.name)).toEqual(["Final"]);
    expect(gradedItems(load(fx.clearedWeight)).map((n) => n.name)).toEqual(["Kept"]);
  });

  it("looks inside nested groups", () => {
    expect(gradedItems(load(fx.nested)).map((n) => n.name)).toEqual(["HW 1", "HW 2", "Exam"]);
  });

  it("counts the old `score` field as graded", () => {
    expect(gradedItems(load(fx.legacyScoreField))).toHaveLength(2);
  });
});

describe("requiredAverage", () => {
  const root = () => load(fx.customWeights);

  it("finds the average needed on the rest", () => {
    // (50·90 + 25·80 + 25·x) / 100 = 85  →  x = 80
    const need = requiredAverage(root(), 85);
    expect(need?.status).toBe("needed");
    if (need?.status === "needed") expect(need.value).toBeCloseTo(80, 4);
    expect(need?.count).toBe(1);
  });

  it("counts every ungraded item, even in different categories", () => {
    const quizzes = (name: string) => ({ name, weight: 50, children: [{ name: "Quiz 1", weight: 1, pointsNum: null }] });
    const saved = { title: "Quizzes", root: { name: "Root", weight: 100, children: [quizzes("Labs"), quizzes("Lectures")] } };
    expect(requiredAverage(load(saved), 90)?.count).toBe(2);
  });

  it("reports a target that's already secured", () => {
    expect(requiredAverage(root(), 60)?.status).toBe("secured");
  });

  it("reports a target that can't be reached", () => {
    expect(requiredAverage(root(), 95)?.status).toBe("unreachable");
  });

  it("reports when nothing is left", () => {
    expect(requiredAverage(load(fx.nested), 80)?.status).toBe("none-left");
  });

  it("is null without a target", () => {
    expect(requiredAverage(root(), null)).toBeNull();
  });
});

describe("categoryContributions", () => {
  it("splits the grade into points per category", () => {
    const { parts, total, lost } = categoryContributions(load(fx.customWeights));
    expect(parts.map((p) => p.name)).toEqual(["Homework", "Midterm"]);
    expect(parts[0].points).toBeCloseTo(60, 6);
    expect(parts[1].points).toBeCloseTo(26.667, 3);
    expect(total).toBeCloseTo(86.667, 3);
    expect(lost).toBeCloseTo(13.333, 3);
  });

  it("leaves out dropped items and marks bonus ones", () => {
    expect(categoryContributions(load(fx.dropLowest)).parts.map((p) => p.name)).toEqual(["Quiz 2", "Quiz 3"]);
    expect(categoryContributions(load(fx.bonus)).parts.map((p) => p.isBonus)).toEqual([false, true]);
  });
});
