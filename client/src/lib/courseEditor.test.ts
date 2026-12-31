import { describe, expect, it } from "vitest";
import { editorReducer, initEditor, type EditorAction, type EditorState } from "./courseEditor";
import { normalizeCourse } from "./courseFormat";
import { getAt } from "./gradeTree";
import * as fx from "./testFixtures";

const open = (saved: unknown): EditorState => initEditor({ ...normalizeCourse(saved), id: "test", revision: 0 });
const run = (state: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, state);
const names = (state: EditorState, path: number[] = []) => {
  const node = getAt(state.course.root, path);
  return node?.kind === "group" ? node.children.map((c) => c.name) : [];
};

describe("editorReducer: editing fields", () => {
  it("changes only the field it names", () => {
    const before = open(fx.customWeights);
    const after = run(before, { type: "setEarned", path: [2], earned: 70 }, { type: "rename", path: [0], name: "HW" });
    expect(getAt(after.course.root, [2])).toMatchObject({ name: "Final", earned: 70 });
    expect(names(after)).toEqual(["HW", "Midterm", "Final"]);
    // The old state is left as it was
    expect(getAt(before.course.root, [2])).toMatchObject({ earned: null });
  });

  it("sets course-wide fields", () => {
    const state = run(open(fx.customWeights), { type: "setTitle", title: "Renamed" }, { type: "setTarget", target: null });
    expect(state.course).toMatchObject({ title: "Renamed", target: null });
  });
});

describe("editorReducer: names", () => {
  it("ignores a rename to a name in use", () => {
    const start = open(fx.nested);
    expect(run(start, { type: "rename", path: [0, 0], name: "Exam" })).toBe(start);
  });

  it("gives every added category and first item a new name", () => {
    const state = run(
      open(fx.customWeights),
      { type: "addCategory" },
      { type: "addCategory" },
      { type: "addSubcategory", path: [3] },
      { type: "addSubcategory", path: [4] }
    );
    expect(names(state, [3])).toEqual(["Item 1", "New category"]);
    expect(names(state, [4])).toEqual(["Item 2", "New category (2)"]);
    expect(names(state, [3, 1])).toEqual(["Item 3"]);
    expect(names(state, [4, 1])).toEqual(["Item 4"]);
  });

  it("keeps the name and id when an item becomes a category and back", () => {
    const start = open(fx.customWeights);
    const category = run(start, { type: "addItems", path: [0], names: ["HW 1"] });
    const item = run(category, { type: "delete", path: [0, 0] });
    const { id } = start.course.root.children[0];
    expect(getAt(category.course.root, [0])).toMatchObject({ kind: "group", name: "Homework", id });
    expect(getAt(item.course.root, [0])).toMatchObject({ kind: "item", name: "Homework", id });
  });
});

describe("editorReducer: adding rows", () => {
  it("adds an item after the selected item, selects it and asks for focus", () => {
    const state = run(open(fx.customWeights), { type: "select", path: [0] }, { type: "addItem" });
    expect(names(state)).toEqual(["Homework", "", "Midterm", "Final"]);
    expect(state.selectedPath).toEqual([1]);
    expect(state.focusId).toBe(getAt(state.course.root, [1])?.id);
  });

  it("adds an item inside a selected category and unfolds it", () => {
    const start = open(fx.nested);
    const homeworkId = getAt(start.course.root, [0])?.id ?? -1;
    const state = run(start, { type: "toggleCollapsed", id: homeworkId }, { type: "select", path: [0] }, { type: "addItem" });
    expect(names(state, [0])).toEqual(["HW 1", "HW 2", ""]);
    expect(state.selectedPath).toEqual([0, 2]);
    expect(state.collapsed.has(homeworkId)).toBe(false);
  });

  it("adds at the end of the course when nothing is selected", () => {
    expect(names(run(open(fx.customWeights), { type: "addItem" }))).toEqual(["Homework", "Midterm", "Final", ""]);
  });

  it("adds a category and selects it", () => {
    const state = run(open(fx.customWeights), { type: "addCategory" });
    const added = getAt(state.course.root, [3]);
    expect(added?.kind).toBe("group");
    expect(state.selectedPath).toEqual([3]);
    expect(state.focusId).toBe(added?.id);
  });

  it("turns an item into a category when sub-items are added to it", () => {
    const state = run(open(fx.customWeights), { type: "addItems", path: [0], names: ["HW 1", "HW 2"] });
    expect(names(state, [0])).toEqual(["HW 1", "HW 2"]);
  });

  it("forgets the focus request once handled", () => {
    expect(run(open(fx.customWeights), { type: "addItem" }, { type: "focused" }).focusId).toBeNull();
  });
});

describe("editorReducer: moving and deleting", () => {
  it("keeps the moved row selected", () => {
    const state = run(open(fx.customWeights), { type: "move", path: [0], dir: 1 });
    expect(names(state)).toEqual(["Midterm", "Homework", "Final"]);
    expect(state.selectedPath).toEqual([1]);
  });

  it("ignores moves past either end", () => {
    const start = open(fx.customWeights);
    expect(run(start, { type: "move", path: [0], dir: -1 })).toBe(start);
  });

  it("deletes a row and selects its category", () => {
    const state = run(open(fx.nested), { type: "select", path: [0, 1] }, { type: "delete", path: [0, 1] });
    expect(names(state, [0])).toEqual(["HW 1"]);
    expect(state.selectedPath).toEqual([0]);
  });

  it("leaves everything alone when a row can't be deleted", () => {
    const start = open(fx.onlyOneNonBonus);
    expect(run(start, { type: "delete", path: [0, 0] })).toBe(start);
  });
});

describe("editorReducer: folding", () => {
  it("folds every top-level category, then unfolds them all", () => {
    const start = open(fx.nested);
    const folded = run(start, { type: "setAllCollapsed", collapsed: true });
    expect([...folded.collapsed]).toEqual([getAt(start.course.root, [0])?.id]);
    expect(run(folded, { type: "setAllCollapsed", collapsed: false }).collapsed.size).toBe(0);
  });
});

describe("editorReducer: loading a newer version", () => {
  it("shows it, keeping the selected row by id and the folded categories", () => {
    const start = open(fx.nested);
    const { id } = start.course.root.children[0];
    const before = run(start, { type: "toggleCollapsed", id }, { type: "select", path: [0, 1] });
    const selectedId = getAt(before.course.root, [0, 1])?.id;
    // Elsewhere, the first category was moved down
    const moved = run(start, { type: "move", path: [0], dir: 1 }).course;

    const after = run(before, { type: "load", course: { ...moved, revision: 1 } });
    expect(after.course.revision).toBe(1);
    expect(after.selectedPath).toEqual([1, 1]);
    expect(getAt(after.course.root, [1, 1])?.id).toBe(selectedId);
    expect([...after.collapsed]).toEqual([id]);
  });

  it("selects nothing if the selected row is gone", () => {
    const start = open(fx.customWeights);
    const latest = run(start, { type: "delete", path: [0] }).course;
    expect(run(start, { type: "select", path: [0] }, { type: "load", course: latest }).selectedPath).toBeNull();
  });
});
