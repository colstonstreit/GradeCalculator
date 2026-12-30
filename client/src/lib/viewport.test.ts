import { describe, expect, it } from "vitest";
import {
  HOME_VIEW,
  MAX_SCORE,
  MIN_SCORE,
  MIN_SPAN,
  clampView,
  gridTicks,
  panBy,
  toPixel,
  toWorld,
  wheelScale,
  zoomAt,
  type Point,
} from "./viewport";

const size = { w: 400, h: 200 };
const MAX_SPAN = MAX_SCORE - MIN_SCORE;

function expectPoint(actual: Point, expected: Point) {
  expect(actual.x).toBeCloseTo(expected.x, 6);
  expect(actual.y).toBeCloseTo(expected.y, 6);
}

describe("toWorld and toPixel", () => {
  it("puts the lowest scores at the bottom left", () => {
    expectPoint(toWorld({ x: 0, y: size.h }, HOME_VIEW, size), { x: -10, y: -10 });
    expectPoint(toWorld({ x: size.w, y: 0 }, HOME_VIEW, size), { x: 110, y: 110 });
  });

  it("undo each other", () => {
    const view = { x: 20, y: 35, w: 50, h: 30 };
    const pixel = { x: 130, y: 45 };
    expectPoint(toPixel(toWorld(pixel, view, size), view, size), pixel);
  });
});

describe("clampView", () => {
  it("leaves a view within the limits alone", () => {
    expect(clampView(HOME_VIEW)).toEqual(HOME_VIEW);
  });

  it("stops at the edges of the chart", () => {
    expect(clampView({ x: -50, y: 500, w: 100, h: 100 })).toEqual({ x: MIN_SCORE, y: MAX_SCORE - 100, w: 100, h: 100 });
  });

  it("limits the zoom in both directions", () => {
    expect(clampView({ x: 50, y: 50, w: 0.01, h: 0.01 })).toEqual({ x: 50, y: 50, w: MIN_SPAN, h: MIN_SPAN });
    expect(clampView({ x: 50, y: 50, w: 999, h: 999 })).toEqual({ x: MIN_SCORE, y: MIN_SCORE, w: MAX_SPAN, h: MAX_SPAN });
  });
});

describe("zoomAt", () => {
  it("keeps the point under the cursor in place", () => {
    const cursor = { x: 300, y: 50 };
    const zoomed = zoomAt(HOME_VIEW, 0.5, cursor, cursor, size);
    expect(zoomed.w).toBe(60);
    expectPoint(toWorld(cursor, zoomed, size), toWorld(cursor, HOME_VIEW, size));
  });

  it("moves the point between two fingers along with them", () => {
    const from = { x: 200, y: 100 };
    const to = { x: 230, y: 80 };
    const zoomed = zoomAt(HOME_VIEW, 0.5, from, to, size);
    expectPoint(toWorld(to, zoomed, size), toWorld(from, HOME_VIEW, size));
  });

  it("doesn't slide when zooming past the limit", () => {
    const closest = { x: 50, y: 50, w: MIN_SPAN, h: MIN_SPAN };
    const fingers = { x: 300, y: 50 };
    const zoomed = zoomAt(closest, 0.1, fingers, fingers, size);
    expect(zoomed.w).toBe(MIN_SPAN);
    expectPoint(zoomed, closest);
  });
});

describe("panBy", () => {
  const view = { x: 40, y: 40, w: 40, h: 40 };

  it("moves the chart with the pointer", () => {
    // Dragging right and down by a quarter of the canvas shows lower x and higher y scores
    expect(panBy(view, 100, 50, size)).toEqual({ x: 30, y: 50, w: 40, h: 40 });
  });

  it("stops at the edges without changing the zoom", () => {
    expect(panBy(view, 10_000, 10_000, size)).toEqual({ x: MIN_SCORE, y: MAX_SCORE - 40, w: 40, h: 40 });
  });
});

describe("wheelScale", () => {
  it("zooms out scrolling down, and back by the same amount scrolling up", () => {
    expect(wheelScale(100)).toBeCloseTo(1.2, 6);
    expect(wheelScale(100) * wheelScale(-100)).toBeCloseTo(1, 6);
  });
});

describe("gridTicks", () => {
  it("uses round numbers inside the view", () => {
    expect(gridTicks(10, 120, 8)).toEqual([20, 40, 60, 80, 100, 120]);
  });

  it("uses smaller gaps when zoomed in", () => {
    expect(gridTicks(49.5, 4, 8)).toEqual([49.5, 50, 50.5, 51, 51.5, 52, 52.5, 53, 53.5]);
  });
});
