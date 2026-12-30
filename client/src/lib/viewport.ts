/**
 * The math behind the What-if chart's panning and zooming.
 *
 * "World" points are scores in %, with y pointing up. "Pixel" points are measured from the canvas's top left corner,
 * with y pointing down. `size` is the canvas's size in the same pixels as the points (CSS or device pixels).
 */
export interface Point {
  x: number;
  y: number;
}

export interface Size {
  w: number;
  h: number;
}

/** The part of the world that's showing: its lowest x and y, and how much it spans. */
export interface View extends Point, Size {}

export const HOME_VIEW: View = { x: -10, y: -10, w: 120, h: 120 };

/** The lowest and highest scores the chart can show. */
export const MIN_SCORE = -10;
export const MAX_SCORE = 210;
/** How far in the chart can zoom, in % shown along an axis. */
export const MIN_SPAN = 0.5;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
const clampSpan = (span: number) => clamp(span, MIN_SPAN, MAX_SCORE - MIN_SCORE);

/** The nearest view that's within the zoom limits and shows nothing outside the chart. */
export function clampView(view: View): View {
  const w = clampSpan(view.w);
  const h = clampSpan(view.h);
  return { w, h, x: clamp(view.x, MIN_SCORE, MAX_SCORE - w), y: clamp(view.y, MIN_SCORE, MAX_SCORE - h) };
}

export function toWorld(pixel: Point, view: View, size: Size): Point {
  return {
    x: view.x + (pixel.x / size.w) * view.w,
    y: view.y + (1 - pixel.y / size.h) * view.h,
  };
}

export function toPixel(world: Point, view: View, size: Size): Point {
  return {
    x: ((world.x - view.x) / view.w) * size.w,
    y: size.h - ((world.y - view.y) / view.h) * size.h,
  };
}

/**
 * Shows `scale` times as much (below 1 zooms in), moving the world point under pixel `from` to pixel `to`.
 * The two are the same for a wheel zoom; in a pinch they're the old and new midpoints between the fingers.
 */
export function zoomAt(view: View, scale: number, from: Point, to: Point, size: Size): View {
  const anchor = toWorld(from, view, size);
  // Limit the zoom before placing the anchor. Otherwise the chart slides when zooming past a limit.
  const w = clampSpan(view.w * scale);
  const h = clampSpan(view.h * scale);
  return clampView({ w, h, x: anchor.x - (to.x / size.w) * w, y: anchor.y - (1 - to.y / size.h) * h });
}

/** Drags the chart by a distance in pixels. */
export function panBy(view: View, dx: number, dy: number, size: Size): View {
  return clampView({ ...view, x: view.x - (dx / size.w) * view.w, y: view.y + (dy / size.h) * view.h });
}

/** The zoomAt scale for a wheel event. Scrolling up undoes scrolling down by the same amount. */
export function wheelScale(deltaY: number): number {
  return deltaY >= 0 ? 1 + deltaY * 0.002 : 1 / (1 - deltaY * 0.002);
}

const TICK_GAPS = [100, 50, 20, 10, 5, 2, 1, 0.5, 0.1, 0.05, 0.01];

/** Where to draw grid lines along an axis: at round numbers, with the smallest gap that fits at most `maxGaps` times. */
export function gridTicks(start: number, span: number, maxGaps: number): number[] {
  const gap = TICK_GAPS.findLast((g) => g >= span / maxGaps) ?? TICK_GAPS[0];
  const ticks: number[] = [];
  for (let tick = Math.ceil(start / gap) * gap; tick <= start + span; tick += gap) ticks.push(tick);
  return ticks;
}
