import { floor, round } from "../../lib/grading";
import { gridTicks, toPixel, toWorld, type Point, type Size, type View } from "../../lib/viewport";

export interface ScoreChartData {
  /** The course grade with these scores on the x and y axes, or null if there isn't one. */
  computeScore: (x: number, y: number) => number | null;
  /** Null shades the whole chart one colour. */
  target: number | null;
  xName?: string;
  yName?: string;
}

interface DrawOptions extends ScoreChartData {
  view: View;
  /** The canvas's size in CSS pixels. */
  size: Size;
  /** Where to draw the pointer marker, in CSS pixels. */
  hover: Point | null;
  showTooltip: boolean;
}

/** What each drawing step needs. Sizes and points are in device pixels; multiply CSS pixels by `dpr`. */
interface Chart {
  ctx: CanvasRenderingContext2D;
  view: View;
  size: Size;
  dpr: number;
  font: string;
  colors: ReturnType<typeof readColors>;
}

/** Draws the whole What-if chart: which scores on the two axes reach the target. */
export function drawScoreChart(canvas: HTMLCanvasElement, options: DrawOptions) {
  const ctx = canvas.getContext("2d");
  if (!ctx || !options.size.w || !options.size.h) return;
  const dpr = window.devicePixelRatio || 1;
  const size = { w: Math.round(options.size.w * dpr), h: Math.round(options.size.h * dpr) };
  if (canvas.width !== size.w || canvas.height !== size.h) {
    canvas.width = size.w;
    canvas.height = size.h;
  }

  const style = getComputedStyle(canvas);
  const chart: Chart = {
    ctx,
    view: options.view,
    size,
    dpr,
    font: style.fontFamily || "sans-serif",
    colors: readColors(style),
  };
  const xTicks = gridTicks(chart.view.x, chart.view.w, 8);
  const yTicks = gridTicks(chart.view.y, chart.view.h, 6);

  // Later steps cover earlier ones: the boundary goes over the grid, and the labels over both
  const cutoffs = options.target === null ? null : findCutoffs(chart, options.computeScore, options.target);
  shadeRegions(chart, cutoffs);
  drawGrid(chart, xTicks, yTicks);
  if (cutoffs) drawBoundary(chart, cutoffs);
  drawLabels(chart, xTicks, yTicks);
  if (options.hover) {
    const at = { x: options.hover.x * dpr, y: options.hover.y * dpr };
    drawMarker(chart, at);
    if (options.showTooltip) drawTooltip(chart, at, options);
  }
}

/** The chart's colours, from the variables in global.css. */
function readColors(style: CSSStyleDeclaration) {
  const color = (name: string) => style.getPropertyValue(name).trim();
  return {
    reach: color("--good-fill"),
    miss: color("--warn-bg"),
    boundary: color("--good"),
    noTarget: color("--border"),
    label: color("--muted"),
    ink: color("--ink"),
    surface: color("--surface"),
  };
}

/** For each pixel row, the first column that reaches the target (the canvas's width if none does). */
function findCutoffs({ view, size }: Chart, computeScore: ScoreChartData["computeScore"], target: number): number[] {
  const reaches = (x: number, y: number) => {
    const world = toWorld({ x, y }, view, size);
    const score = computeScore(world.x, world.y);
    return score !== null && score >= target;
  };
  return Array.from({ length: size.h }, (_, y) => {
    // Binary search: a higher score on an axis never lowers the grade
    let lo = 0;
    let hi = size.w;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (reaches(mid, y)) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  });
}

/** Fills the canvas with the two regions, or with one colour if there are no cutoffs. */
function shadeRegions({ ctx, size, colors }: Chart, cutoffs: number[] | null) {
  const reach = toRgb(ctx, colors.reach);
  const miss = toRgb(ctx, colors.miss);
  const noTarget = toRgb(ctx, colors.noTarget);
  // Setting pixels directly keeps dragging smooth; filling shapes instead made some frames about three times slower
  const image = ctx.createImageData(size.w, size.h);
  for (let y = 0; y < size.h; y++) {
    for (let x = 0; x < size.w; x++) {
      const [r, g, b] = !cutoffs ? noTarget : x < cutoffs[y] ? miss : reach;
      const i = (y * size.w + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

/** The red, green and blue in any opaque CSS colour. */
function toRgb(ctx: CanvasRenderingContext2D, color: string): [number, number, number] {
  // The canvas turns whatever it's given into #rrggbb
  ctx.fillStyle = color;
  const value = parseInt(ctx.fillStyle.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

function drawGrid({ ctx, view, size, dpr }: Chart, xTicks: number[], yTicks: number[]) {
  // 0% and 100% get thicker lines
  const lineWidth = (tick: number) => (Math.abs(tick) < 1e-9 || Math.abs(tick - 100) < 1e-9 ? 3 : 1) * dpr;
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  for (const tick of xTicks) {
    const { x } = toPixel({ x: tick, y: 0 }, view, size);
    ctx.lineWidth = lineWidth(tick);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size.h);
    ctx.stroke();
  }
  for (const tick of yTicks) {
    const { y } = toPixel({ x: 0, y: tick }, view, size);
    ctx.lineWidth = lineWidth(tick);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size.w, y);
    ctx.stroke();
  }
}

/**
 * The line between the two regions. Stroking a path through each row's cutoff keeps it equally thick at any slope;
 * steps along the canvas's left or right side aren't boundary.
 */
function drawBoundary({ ctx, size, dpr, colors }: Chart, cutoffs: number[]) {
  ctx.strokeStyle = colors.boundary;
  ctx.lineWidth = 2 * dpr;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let y = 1; y < size.h; y++) {
    const a = cutoffs[y - 1];
    const b = cutoffs[y];
    if ((a === 0 && b === 0) || (a === size.w && b === size.w)) continue;
    ctx.moveTo(a, y - 0.5);
    ctx.lineTo(b, y + 0.5);
  }
  ctx.stroke();
}

function drawLabels({ ctx, view, size, dpr, font, colors }: Chart, xTicks: number[], yTicks: number[]) {
  ctx.font = `500 ${12 * dpr}px ${font}`;
  ctx.fillStyle = colors.label;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  for (const tick of xTicks) ctx.fillText(`${round(tick)}`, toPixel({ x: tick, y: 0 }, view, size).x, size.h - 4 * dpr);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const tick of yTicks) {
    const { y } = toPixel({ x: 0, y: tick }, view, size);
    // Skip labels that would be cut off at the top or run into the x axis's
    if (y > 16 * dpr && y < size.h - 20 * dpr) ctx.fillText(`${round(tick)}`, 6 * dpr, y);
  }
}

function drawMarker({ ctx, dpr, colors }: Chart, at: Point) {
  ctx.fillStyle = colors.ink;
  ctx.beginPath();
  ctx.arc(at.x, at.y, 5 * dpr, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = colors.surface;
  ctx.lineWidth = 2 * dpr;
  ctx.stroke();
}

function drawTooltip({ ctx, view, size, dpr, font, colors }: Chart, at: Point, { computeScore, xName, yName }: ScoreChartData) {
  const world = toWorld(at, view, size);
  const score = computeScore(world.x, world.y);
  const line1 = `${xName ?? "X"} ${round(world.x)}%${yName ? `, ${yName} ${round(world.y)}%` : ""}`;
  const line2 = `Course grade ${score === null ? "N/A" : `${floor(score)}%`}`;

  ctx.font = `600 ${12 * dpr}px ${font}`;
  const width = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width) + 20 * dpr;
  const height = 42 * dpr;
  // Above and to the right of the pointer, unless that's off the canvas
  let x = at.x + 14 * dpr;
  let y = at.y - height - 10 * dpr;
  if (x + width > size.w) x = at.x - width - 14 * dpr;
  if (y < 0) y = at.y + 14 * dpr;

  ctx.shadowColor = "rgba(0,0,0,0.15)";
  ctx.shadowBlur = 12 * dpr;
  ctx.fillStyle = colors.surface;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 8 * dpr);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = colors.ink;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(line1, x + 10 * dpr, y + 7 * dpr);
  ctx.font = `400 ${12 * dpr}px ${font}`;
  ctx.fillText(line2, x + 10 * dpr, y + 23 * dpr);
}
