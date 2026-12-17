import { describe, expect, it } from "vitest";
import { clientErrorStatus } from "./errors";

describe("clientErrorStatus", () => {
  it("reads the 4xx status the body parsers attach", () => {
    expect(clientErrorStatus(Object.assign(new SyntaxError("Unexpected token"), { status: 400 }))).toBe(400);
    expect(clientErrorStatus(Object.assign(new Error("too large"), { statusCode: 413 }))).toBe(413);
  });

  it("treats everything else as a server error", () => {
    expect(clientErrorStatus(new Error("connection refused"))).toBeNull();
    expect(clientErrorStatus(Object.assign(new Error("bad gateway"), { status: 502 }))).toBeNull();
    expect(clientErrorStatus({ status: "400" })).toBeNull();
    expect(clientErrorStatus("a thrown string")).toBeNull();
    expect(clientErrorStatus(null)).toBeNull();
  });
});
