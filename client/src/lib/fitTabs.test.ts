import { describe, expect, it } from "vitest";
import { fitTabs, MORE_BUTTON_WIDTH } from "./fitTabs";

describe("fitTabs", () => {
  const widths = [100, 100, 100, 100];

  it("shows every tab when they all fit, without keeping room for the button", () => {
    expect([...fitTabs(widths, 400, -1)]).toEqual([0, 1, 2, 3]);
  });

  it("keeps room for the button when they don't", () => {
    expect([...fitTabs(widths, 200 + MORE_BUTTON_WIDTH, -1)]).toEqual([0, 1]);
    expect([...fitTabs(widths, 199 + MORE_BUTTON_WIDTH, -1)]).toEqual([0]);
  });

  it("always shows the active tab, in place of the last one that would fit", () => {
    expect(fitTabs(widths, 200 + MORE_BUTTON_WIDTH, 3)).toEqual(new Set([0, 3]));
    expect(fitTabs(widths, 50, 3)).toEqual(new Set([3]));
  });

  it("shows nothing when there are no tabs", () => {
    expect(fitTabs([], 400, -1).size).toBe(0);
  });
});
