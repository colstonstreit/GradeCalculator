import { describe, expect, it } from "vitest";
import type { Course, GradeNode } from "../types";
import { exportFileName, newCourse, normalizeCourse, serializeCourse } from "./courseFormat";
import { templateCourse } from "../../../common/course";
import * as fx from "./testFixtures";

/** A node tree with the ids taken out, for comparing two loads of the same course. */
function withoutIds(node: GradeNode): unknown {
  if (node.kind === "item") {
    const { id: _id, ...rest } = node;
    return rest;
  }
  const { id: _id, children, ...rest } = node;
  return { ...rest, children: children.map(withoutIds) };
}

const comparable = (course: Course) => ({ ...course, root: withoutIds(course.root) });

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

  it("keeps only the names of the old What-if axes", () => {
    const saved = {
      ...fx.customWeights,
      whatIfData: { unknownX: { name: "Final", weight: 25, pointsNum: null }, unknownY: null, envSliderValues: { Quiz: 75 } },
    };
    expect(normalizeCourse(saved).whatIf).toEqual({ xAxis: "Final", yAxis: null, sliders: { Quiz: 75 } });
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
      expect(stored.version).toBe(2);
      expect(comparable(normalizeCourse(stored))).toEqual(comparable(course));
    }
  });

  it("leaves ids out", () => {
    expect(JSON.stringify(serializeCourse(normalizeCourse(fx.nested)))).not.toContain('"id"');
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
