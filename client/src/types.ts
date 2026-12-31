/** The course types the app works with. They're the saved types from common/course.ts, where each field is documented. */
import type { StoredCourse, StoredGroup, StoredItem, StoredNode, WeightMode, WhatIfSettings } from "../../common/course";

export type { WeightMode, WhatIfSettings };

export type Item = StoredItem;
export type Group = StoredGroup;
export type GradeNode = StoredNode;

/** What a saved course or export file holds, once the fields that some files leave out have been filled in. */
export type CourseContent = Required<Omit<StoredCourse, "version">>;

export interface Course extends CourseContent {
  /** Given by the store when the course is created, and never changed. Not in export files. */
  id: string;
  /**
   * How many times the course has been saved. A save says which revision it's based on, so the store can tell when the
   * course has changed somewhere else since (see courseStore.ts). Not in export files.
   */
  revision: number;
}
