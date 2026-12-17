import type { Course } from "../types";
import { emptyWhatIf } from "./courseFormat";
import { newGroup, newItem } from "./nodes";

/** A new course: Homework 50%, Midterm 25%, Final 25%, aiming for 90%. Matches the server's template. */
export function newCourse(title: string): Course {
  return {
    title,
    root: newGroup({
      name: "Root",
      weight: 100,
      children: [
        newItem({ name: "Homework", weight: 50 }),
        newItem({ name: "Midterm", weight: 25 }),
        newItem({ name: "Final", weight: 25 }),
      ],
    }),
    target: 90,
    whatIf: emptyWhatIf(),
  };
}
