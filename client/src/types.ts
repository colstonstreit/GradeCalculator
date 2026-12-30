/** The course types the app works with. They're the saved types from common/course.ts, where each field is documented. */
import type { StoredCourse, StoredGroup, StoredItem, StoredNode, WeightMode, WhatIfSettings } from "../../common/course";

export type { WeightMode, WhatIfSettings };

export type Item = StoredItem;
export type Group = StoredGroup;
export type GradeNode = StoredNode;

/** A saved course after loading, when the fields that some files leave out have been filled in. */
export type Course = Required<Omit<StoredCourse, "version">>;
