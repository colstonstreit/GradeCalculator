import { describe, expect, it } from "vitest";
import { freeTitle, exportFileName, newCourse, normalizeCourse, serializeCourse } from "./courseFormat";
import { templateCourse } from "../../../common/course";
import * as fx from "./testFixtures";

describe("normalizeCourse (old format)", () => {
  it("converts items and groups", () => {
    const { root } = normalizeCourse(fx.nested);
    const [homework, exam] = root.children;
    expect(homework).toMatchObject({ kind: "group", name: "Homework", weight: 40, weightMode: "custom", dropCount: 0, capped: false });
    expect(exam).toMatchObject({ kind: "item", name: "Exam", weight: 60, earned: 70, possible: 100, isBonus: false });
  });

  it("renames weighting modes", () => {
    expect(normalizeCourse(fx.dropLowest).root.weightMode).toBe("equal");
    expect(normalizeCourse(fx.pointBased).root.weightMode).toBe("points");
  });

  it("reads the old `score` field and turns a cleared weight into 0", () => {
    expect(normalizeCourse(fx.legacyScoreField).root.children[0]).toMatchObject({ earned: 70, possible: 100 });
    expect(normalizeCourse(fx.clearedWeight).root.children[0].weight).toBe(0);
  });

  it("renames desiredScore to target, keeping a cleared one", () => {
    expect(normalizeCourse(fx.customWeights).target).toBe(90);
    expect(normalizeCourse(fx.nested).target).toBeNull();
  });

  it("gives a template export (no target at all) the default target", () => {
    const { desiredScore: _, ...template } = fx.customWeights;
    expect(normalizeCourse(template).target).toBe(90);
  });

  it("finds the items the old What-if settings named", () => {
    const saved = {
      ...fx.customWeights,
      whatIfData: { unknownX: { name: "Final", weight: 25, pointsNum: null }, unknownY: null, envSliderValues: { Midterm: 75, Gone: 50 } },
    };
    const { root, whatIf } = normalizeCourse(saved);
    const [, midterm, final] = root.children;
    expect(whatIf).toEqual({ xAxis: final.id, yAxis: null, sliders: { [midterm.id]: 75 } });
  });

  it("gives every node a unique id", () => {
    const { root } = normalizeCourse(fx.nested);
    const ids = [root, ...root.children, ...(root.children[0].kind === "group" ? root.children[0].children : [])].map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("rejects things that aren't courses", () => {
    expect(() => normalizeCourse(null)).toThrow();
    expect(() => normalizeCourse({ title: "No root" })).toThrow();
    expect(() => normalizeCourse({ title: "Item root", root: { name: "Root", weight: 1 } })).toThrow();
  });
});

describe("normalizeCourse: version 2", () => {
  const item = (name: string, earned: number | null = null) => ({ kind: "item", name, weight: 1, isBonus: false, earned, possible: 100 });
  const group = (name: string, ...children: unknown[]) => ({
    kind: "group",
    name,
    weight: 1,
    isBonus: false,
    weightMode: "custom",
    children,
  });
  const v2 = (whatIf: unknown, ...children: unknown[]) => ({
    version: 2,
    title: "Old",
    root: group("Root", ...children),
    target: 90,
    whatIf,
  });

  it("numbers repeated names, skipping numbers used further on", () => {
    const { root } = normalizeCourse(v2(undefined, item("Quiz"), group("quiz", item("Quiz")), item("Quiz (2)"), item(""), item("")));
    expect(root.children.map((c) => c.name)).toEqual(["Quiz", "quiz (3)", "Quiz (2)", "", ""]);
    expect(root.children[1]).toMatchObject({ children: [{ name: "Quiz (4)" }] });
  });

  it("gives a shared name's What-if values to each item that had it", () => {
    const saved = v2({ xAxis: "Quiz", yAxis: null, sliders: { Quiz: 70 } }, item("Quiz", 100), item("Quiz"), item("Quiz"));
    const { root, whatIf } = normalizeCourse(saved);
    const [graded, second, third] = root.children.map((c) => c.id);
    // The axis goes to the first one still ungraded
    expect(whatIf).toEqual({ xAxis: second, yAxis: null, sliders: { [graded]: 70, [second]: 70, [third]: 70 } });
  });
});

describe("normalizeCourse: ids", () => {
  const withIds = (...ids: unknown[]) => {
    const saved = newCourse("CS 101");
    return {
      ...serializeCourse(saved),
      root: { ...saved.root, id: 900_001, children: ids.map((id, i) => ({ ...saved.root.children[0], name: `HW ${i}`, id })) },
    };
  };

  it("keeps saved ids and never reuses them for new ones", () => {
    // The missing id is filled in while a higher one is still to come
    const ids = normalizeCourse(withIds(undefined, 900_002, 900_003)).root.children.map((c) => c.id);
    expect(ids.slice(1)).toEqual([900_002, 900_003]);
    expect(ids[0]).toBeGreaterThan(900_003);
  });

  it("replaces repeated and invalid ids", () => {
    const ids = normalizeCourse(withIds(5, 5, "6", -1, 1.5, Number.MAX_SAFE_INTEGER)).root.children.map((c) => c.id);
    expect(ids[0]).toBe(5);
    expect(new Set(ids).size).toBe(6);
    expect(ids.every((id) => Number.isSafeInteger(id) && id > 0)).toBe(true);
    expect(ids).not.toContain(Number.MAX_SAFE_INTEGER);
  });

  it("drops What-if settings for items that are gone", () => {
    const saved = { ...withIds(5, 6), whatIf: { xAxis: 5, yAxis: 77, sliders: { 6: 60, 77: 50 } } };
    expect(normalizeCourse(saved).whatIf).toEqual({ xAxis: 5, yAxis: null, sliders: { 6: 60 } });
  });
});

describe("newCourse", () => {
  it("is the common template, the same one the server creates", () => {
    expect(serializeCourse(newCourse("CS 101"))).toEqual(templateCourse("CS 101"));
  });
});

describe("serializeCourse", () => {
  it("round-trips every fixture through the new format", () => {
    for (const saved of Object.values(fx).filter((v) => typeof v === "object")) {
      const course = normalizeCourse(saved);
      const stored = JSON.parse(JSON.stringify(serializeCourse(course)));
      expect(stored.version).toBe(3);
      expect(normalizeCourse(stored)).toEqual(course);
    }
  });
});

describe("a course's own id", () => {
  it("isn't saved with it, so an export never carries it", () => {
    const course = { ...newCourse("CS 101"), id: "abc" };
    expect(serializeCourse(course)).not.toHaveProperty("id");
    expect(normalizeCourse({ ...serializeCourse(course), id: "abc" })).not.toHaveProperty("id");
  });
});

describe("exportFileName", () => {
  it("keeps ordinary titles as they are", () => {
    expect(exportFileName("CS 101 (Fall)")).toBe("CS 101 (Fall)");
  });

  it("replaces characters file systems don't allow", () => {
    expect(exportFileName("Math 2/3: Intro?")).toBe("Math 2-3- Intro-");
  });

  it("falls back to a name when nothing is left", () => {
    expect(exportFileName("   ")).toBe("course");
  });
});

describe("freeTitle", () => {
  it("adds the first free number to a taken title", () => {
    expect(freeTitle("CS 101", new Set(["Physics"]))).toBe("CS 101");
    expect(freeTitle("CS 101", new Set(["CS 101", "CS 101 (2)"]))).toBe("CS 101 (3)");
  });

  it("stays within the length limit", () => {
    const long = "x".repeat(60);
    expect(freeTitle(long, new Set([long]))).toBe(`${"x".repeat(56)} (2)`);
  });
});
