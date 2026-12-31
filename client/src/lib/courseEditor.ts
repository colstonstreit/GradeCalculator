/**
 * Everything that can change while a course is open, as one reducer (used by components/course/CourseEditor.tsx).
 *
 * Components describe what the user did, e.g. `dispatch({ type: "setEarned", path, earned: 92 })`, and this
 * works out the new state. The tree edits themselves are in gradeTree.ts; this decides which ones to make
 * and what to select or focus afterwards, so the rules live in one place and can be tested without React.
 */
import type { Dispatch } from "react";
import type { Course, GradeNode, WeightMode, WhatIfSettings } from "../types";
import { newGroup, newItem } from "./nodes";
import {
  addItems,
  appendChildren,
  deleteNode,
  deleteProblem,
  getAt,
  insertAfter,
  moveNode,
  nameProblem,
  newItemNames,
  setEarned,
  setFields,
  setGroupFields,
  setPossible,
  setWeightMode,
  toggleBonus,
  unusedName,
  type Path,
} from "./gradeTree";

export interface EditorState {
  course: Course;
  /** The row whose settings are showing, or null for none. */
  selectedPath: Path | null;
  /** Ids of the categories folded shut in the table. */
  collapsed: ReadonlySet<number>;
  /** A row that was just added, whose name field should get the cursor. Cleared with "focused". */
  focusId: number | null;
}

export type EditorAction =
  // A newer version of the same course, saved somewhere else
  | { type: "load"; course: Course }
  // Course-wide fields
  | { type: "setTitle"; title: string }
  | { type: "setTarget"; target: number | null }
  | { type: "setWhatIf"; whatIf: WhatIfSettings }
  // One row's fields
  | { type: "rename"; path: Path; name: string }
  | { type: "setWeight"; path: Path; weight: number }
  | { type: "setEarned"; path: Path; earned: number | null }
  | { type: "setPossible"; path: Path; possible: number }
  | { type: "toggleBonus"; path: Path }
  // One category's settings
  | { type: "setWeightMode"; path: Path; mode: WeightMode }
  | { type: "setDropCount"; path: Path; dropCount: number }
  | { type: "setCapped"; path: Path; capped: boolean }
  // Adding, moving and deleting rows
  | { type: "addItem" }
  | { type: "addCategory" }
  | { type: "addItems"; path: Path; names: string[] }
  | { type: "addSubcategory"; path: Path }
  | { type: "move"; path: Path; dir: -1 | 1 }
  | { type: "delete"; path: Path }
  // The table itself
  | { type: "select"; path: Path }
  | { type: "toggleCollapsed"; id: number }
  | { type: "setAllCollapsed"; collapsed: boolean }
  | { type: "focused" };

export type EditorDispatch = Dispatch<EditorAction>;

export function initEditor(course: Course): EditorState {
  return { course, selectedPath: null, collapsed: new Set(), focusId: null };
}

/** Where the node with this id is, or null if there's none. */
function pathOf(node: GradeNode, id: number): Path | null {
  if (node.id === id) return [];
  if (node.kind === "item") return null;
  for (const [index, child] of node.children.entries()) {
    const path = pathOf(child, id);
    if (path) return [index, ...path];
  }
  return null;
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const { course } = state;
  const { root } = course;
  const withRoot = (newRoot: typeof root): EditorState => ({ ...state, course: { ...course, root: newRoot } });

  switch (action.type) {
    case "load": {
      // Rows may have moved, so find the selected one again by its id. Folded categories are stored by id already.
      const selected = state.selectedPath ? getAt(root, state.selectedPath) : undefined;
      const selectedPath = selected ? pathOf(action.course.root, selected.id) : null;
      return { ...state, course: action.course, selectedPath, focusId: null };
    }

    case "setTitle":
      return { ...state, course: { ...course, title: action.title } };
    case "setTarget":
      return { ...state, course: { ...course, target: action.target } };
    case "setWhatIf":
      return { ...state, course: { ...course, whatIf: action.whatIf } };

    case "rename":
      // The name fields explain why (see TextInput); this makes sure a repeated name never gets in
      if (nameProblem(root, action.path, action.name) !== null) return state;
      return withRoot(setFields(root, action.path, { name: action.name }));
    case "setWeight":
      return withRoot(setFields(root, action.path, { weight: action.weight }));
    case "setEarned":
      return withRoot(setEarned(root, action.path, action.earned));
    case "setPossible":
      return withRoot(setPossible(root, action.path, action.possible));
    case "toggleBonus":
      return withRoot(toggleBonus(root, action.path));

    case "setWeightMode":
      return withRoot(setWeightMode(root, action.path, action.mode));
    case "setDropCount":
      return withRoot(setGroupFields(root, action.path, { dropCount: action.dropCount }));
    case "setCapped":
      return withRoot(setGroupFields(root, action.path, { capped: action.capped }));

    case "addItem": {
      // Inside the selected category, after the selected item, or at the end of the course
      const path = state.selectedPath;
      const selected = path ? getAt(root, path) : undefined;
      let added: { root: typeof root; path: Path };
      if (path && selected?.kind === "group") added = addItems(root, path, [""]);
      else if (path && selected && path.length > 0) added = insertAfter(root, path);
      else added = addItems(root, [], [""]);

      // Unfold the category it went into, so the new row can be seen
      const collapsed = new Set(state.collapsed);
      if (selected?.kind === "group") collapsed.delete(selected.id);
      return {
        course: { ...course, root: added.root },
        selectedPath: added.path,
        collapsed,
        focusId: getAt(added.root, added.path)?.id ?? null,
      };
    }
    case "addCategory": {
      const weight = root.weightMode === "points" ? 100 : root.weightMode === "equal" ? 1 : 10;
      const [itemName] = newItemNames(root, "Item", 1);
      const group = newGroup({ weight, children: [newItem({ name: itemName })] });
      const added = appendChildren(root, [], [group]);
      return { ...withRoot(added.root), selectedPath: added.path, focusId: group.id };
    }
    case "addItems":
      return withRoot(addItems(root, action.path, action.names).root);
    case "addSubcategory": {
      const parent = getAt(root, action.path);
      const mode = parent?.kind === "group" ? parent.weightMode : "custom";
      const [itemName] = newItemNames(root, "Item", 1);
      const group = newGroup({
        name: unusedName(root, "New category"),
        weight: mode === "points" ? 100 : 1,
        children: [newItem({ name: itemName })],
      });
      const added = appendChildren(root, action.path, [group]);
      return { ...withRoot(added.root), selectedPath: added.path };
    }
    case "move": {
      const moved = moveNode(root, action.path, action.dir);
      return moved ? { ...withRoot(moved.root), selectedPath: moved.path } : state;
    }
    case "delete": {
      if (deleteProblem(root, action.path) !== null) return state;
      // Select the parent category, or nothing if the row was top-level
      const selectedPath = action.path.length > 1 ? action.path.slice(0, -1) : null;
      return { ...withRoot(deleteNode(root, action.path)), selectedPath };
    }

    case "select":
      return { ...state, selectedPath: action.path };
    case "toggleCollapsed": {
      const collapsed = new Set(state.collapsed);
      if (!collapsed.delete(action.id)) collapsed.add(action.id);
      return { ...state, collapsed };
    }
    case "setAllCollapsed": {
      // Folding the top-level categories is enough to hide everything under them
      const topGroups = root.children.filter((child) => child.kind === "group").map((child) => child.id);
      return { ...state, collapsed: new Set(action.collapsed ? topGroups : []) };
    }
    case "focused":
      return { ...state, focusId: null };
  }
}
