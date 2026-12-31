import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { newCourse } from "./courseFormat";
import { CourseNotFoundError, CourseOutdatedError, TitleTakenError } from "./courseStore";
import { retryDelay, saveFailure } from "./saveRetry";

describe("saveFailure", () => {
  it("retries when the server can't be reached, has a problem or is too busy", () => {
    for (const status of [0, 429, 500, 502, 503]) expect(saveFailure(new ApiError(status, null))).toBe("retry");
  });

  it("waits for a login when the session expired", () => {
    expect(saveFailure(new ApiError(401, "You are not logged in."))).toBe("session");
  });

  it("gives up on saves that would only fail again", () => {
    for (const status of [400, 404, 413]) expect(saveFailure(new ApiError(status, "No."))).toBe("stuck");
    expect(saveFailure(new TitleTakenError())).toBe("stuck");
  });

  it("asks the user when the course was changed or deleted somewhere else", () => {
    expect(saveFailure(new CourseOutdatedError({ ...newCourse("CS 101"), id: "a", revision: 1 }))).toBe("conflict");
    expect(saveFailure(new CourseNotFoundError())).toBe("conflict");
  });
});

describe("retryDelay", () => {
  it("doubles from 2 seconds up to a minute", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 100].map(retryDelay)).toEqual([2000, 4000, 8000, 16_000, 32_000, 60_000, 60_000, 60_000]);
  });
});
