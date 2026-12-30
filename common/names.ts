/**
 * The rule for names in a course: every item and category has a different one, wherever it is in the course.
 * Unnamed rows are exempt, since new ones start out blank.
 * The client keeps to this while editing, and the server checks it before saving (validateCourse.ts).
 */
import { MAX_NAME_LENGTH } from "./course";

/** Equal for two names that count as the same: case and spaces at either end don't matter. */
export function nameKey(name: string): string {
  return name.trim().normalize("NFC").toLowerCase();
}

/**
 * `name` if it isn't taken, or else with the first free number after it, e.g. "Quiz 1 (2)".
 * `taken` holds name keys (see `nameKey`). A long name is shortened to make room for the number.
 */
export function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!nameKey(name)) return name;
  let free = name;
  for (let n = 2; taken.has(nameKey(free)); n++) {
    const suffix = ` (${n})`;
    // The replace removes half of a character that the cut split in two
    const base = name
      .trim()
      .slice(0, MAX_NAME_LENGTH - suffix.length)
      .replace(/[\uD800-\uDBFF]$/, "");
    free = base.trimEnd() + suffix;
  }
  return free;
}
