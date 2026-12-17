import { describe, expect, it } from "vitest";
import { passwordProblem, readCredentials, usernameProblem } from "./validation";
import { courseBodyProblem, titleProblem } from "../common/validateCourse";
import { templateCourse, type StoredItem } from "../common/course";

describe("readCredentials", () => {
  it("accepts two strings", () => {
    expect(readCredentials({ username: "alice", password: "secret123" })).toEqual({ username: "alice", password: "secret123" });
  });

  it("rejects missing bodies and fields", () => {
    expect(readCredentials(undefined)).toBeNull();
    expect(readCredentials({ username: "alice" })).toBeNull();
  });

  it("rejects query operators in place of strings", () => {
    // Without this, { $gt: "" } would match any username in a MongoDB query
    expect(readCredentials({ username: { $gt: "" }, password: "password123" })).toBeNull();
  });
});

describe("usernameProblem / passwordProblem", () => {
  it("allows 3 to 30 letters, numbers, dots, dashes and underscores", () => {
    expect(usernameProblem("alice_b.c-1")).toBeNull();
    expect(usernameProblem("ab")).not.toBeNull();
    expect(usernameProblem("a".repeat(31))).not.toBeNull();
    expect(usernameProblem("a b")).not.toBeNull();
  });

  it("needs passwords of 8 to 200 characters", () => {
    expect(passwordProblem("12345678")).toBeNull();
    expect(passwordProblem("1234567")).not.toBeNull();
    expect(passwordProblem("x".repeat(201))).not.toBeNull();
  });
});

describe("titleProblem", () => {
  it("needs a name of at most 60 characters", () => {
    expect(titleProblem("CS 101")).toBeNull();
    expect(titleProblem("   ")).not.toBeNull();
    expect(titleProblem("x".repeat(61))).not.toBeNull();
  });
});

describe("courseBodyProblem", () => {
  const item = (name: string, earned: number | null = null): StoredItem => ({
    kind: "item",
    name,
    weight: 1,
    isBonus: false,
    earned,
    possible: 100,
  });
  // Children are `unknown` so tests can put invalid nodes inside
  const group = (name: string, children: unknown[]) => ({
    kind: "group",
    name,
    weight: 1,
    isBonus: false,
    weightMode: "custom",
    dropCount: 0,
    capped: false,
    children,
  });
  const withRoot = (root: unknown) => ({ ...templateCourse("CS 101"), root });

  it("accepts the template course", () => {
    expect(courseBodyProblem(templateCourse("CS 101"))).toBeNull();
  });

  it("accepts nesting as deep as the app allows", () => {
    expect(courseBodyProblem(withRoot(group("Root", [group("A", [group("B", [group("C", [item("D")])])])])))).toBeNull();
  });

  it("rejects nesting deeper than the app allows", () => {
    const tooDeep = group("Root", [group("A", [group("B", [group("C", [group("D", [item("E")])])])])]);
    expect(courseBodyProblem(withRoot(tooDeep))).not.toBeNull();
  });

  it("rejects wrong types anywhere in the tree", () => {
    expect(courseBodyProblem(withRoot(group("Root", [{ ...item("HW"), earned: "x" }])))).not.toBeNull();
    expect(courseBodyProblem(withRoot(group("Root", [{ ...item("HW"), possible: 0 }])))).not.toBeNull();
    expect(courseBodyProblem(withRoot(group("Root", [{ ...group("G", [item("A")]), weightMode: "random" }])))).not.toBeNull();
    expect(courseBodyProblem(withRoot(item("Root")))).not.toBeNull();
  });

  it("rejects too many nodes", () => {
    expect(
      courseBodyProblem(
        withRoot(
          group(
            "Root",
            Array.from({ length: 1000 }, (_, i) => item(`Item ${i}`))
          )
        )
      )
    ).not.toBeNull();
  });

  it("rejects the old format and bad top-level fields", () => {
    expect(courseBodyProblem({ title: "CS 101", desiredScore: 90, root: { name: "Root", weight: 100, children: [] } })).toBe(
      "Unsupported course format."
    );
    expect(courseBodyProblem({ ...templateCourse("CS 101"), target: -5 })).not.toBeNull();
    expect(courseBodyProblem({ ...templateCourse("CS 101"), whatIf: { xAxis: 3, yAxis: null, sliders: {} } })).not.toBeNull();
    expect(courseBodyProblem({ ...templateCourse(" "), root: group("Root", [item("A")]) })).not.toBeNull();
  });
});
