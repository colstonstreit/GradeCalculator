import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { Group, WhatIfSettings } from "../../types";
import { calculateScore, floor, round, ungradedItems } from "../../lib/grading";
import { ResetIcon, SwapIcon } from "../Icons";
import styles from "./WhatIf.module.css";

interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Point {
  x: number;
  y: number;
}

const HOME: View = { x: -10, y: -10, w: 120, h: 120 };
const MIN = -10;
const MAX = 210;

function clampView(v: View): View {
  const w = Math.min(Math.max(0.5, v.w), MAX - MIN);
  const h = Math.min(Math.max(0.5, v.h), MAX - MIN);
  return {
    w,
    h,
    x: Math.min(Math.max(v.x, MIN), MAX - w),
    y: Math.min(Math.max(v.y, MIN), MAX - h),
  };
}

const REACH = [191, 219, 254]; // --good-fill
const MISS = [255, 237, 213]; // --warn-bg
const EDGE = [29, 78, 216]; // --good
const NO_TARGET = [229, 231, 235]; // --border

interface ChartProps {
  computeScore: (x: number, y: number) => number | null;
  /** Null shades the whole chart one colour. */
  target: number | null;
  xName?: string;
  yName?: string;
}

function ScoreChart({ computeScore, target, xName, yName }: ChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<View>(HOME);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<Point | null>(null);
  const [hoverIsMouse, setHoverIsMouse] = useState(true);

  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{ view: View; points: Point[] } | null>(null);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  // Track the canvas's CSS size
  useEffect(() => {
    const canvas = canvasRef.current!;
    const observer = new ResizeObserver(() => {
      const rect = canvas.getBoundingClientRect();
      setSize({ w: rect.width, h: rect.height });
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  const toWorld = useCallback(
    (p: Point, v: View = viewRef.current): Point => ({
      x: v.x + (p.x / size.w) * v.w,
      y: v.y + (1 - p.y / size.h) * v.h,
    }),
    [size]
  );

  // Wheel zoom around the cursor (needs a non-passive listener to stop page scroll)
  useEffect(() => {
    const canvas = canvasRef.current!;
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const p = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const v = viewRef.current;
      const world = toWorld(p, v);
      const scale = e.deltaY >= 0 ? 1 + e.deltaY * 0.002 : 1 / (1 - e.deltaY * 0.002);
      const w = Math.min(Math.max(0.5, v.w * scale), MAX - MIN);
      const h = Math.min(Math.max(0.5, v.h * scale), MAX - MIN);
      setView(clampView({ w, h, x: world.x - (p.x / rect.width) * w, y: world.y - (1 - p.y / rect.height) * h }));
    }
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [toWorld]);

  function local(e: PointerEvent<HTMLCanvasElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function startGesture() {
    gesture.current = pointers.current.size ? { view: viewRef.current, points: [...pointers.current.values()] } : null;
  }

  function onPointerDown(e: PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    setHover(local(e));
    setHoverIsMouse(e.pointerType === "mouse");
    startGesture();
  }

  function onPointerMove(e: PointerEvent<HTMLCanvasElement>) {
    const p = local(e);
    setHover(p);
    setHoverIsMouse(e.pointerType === "mouse");
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (!g || !size.w) return;
    const now = [...pointers.current.values()];

    if (g.points.length >= 2 && now.length >= 2) {
      // Pinch: zoom by the change in finger distance, anchored at the starting midpoint
      const d0 = Math.hypot(g.points[0].x - g.points[1].x, g.points[0].y - g.points[1].y) || 1;
      const d1 = Math.hypot(now[0].x - now[1].x, now[0].y - now[1].y) || 1;
      const c0 = { x: (g.points[0].x + g.points[1].x) / 2, y: (g.points[0].y + g.points[1].y) / 2 };
      const c1 = { x: (now[0].x + now[1].x) / 2, y: (now[0].y + now[1].y) / 2 };
      const anchor = toWorld(c0, g.view);
      const w = g.view.w * (d0 / d1);
      const h = g.view.h * (d0 / d1);
      setView(clampView({ w, h, x: anchor.x - (c1.x / size.w) * w, y: anchor.y - (1 - c1.y / size.h) * h }));
    } else if (g.points.length === 1) {
      // Drag to pan
      const dx = ((p.x - g.points[0].x) / size.w) * g.view.w;
      const dy = ((p.y - g.points[0].y) / size.h) * g.view.h;
      setView(clampView({ ...g.view, x: g.view.x - dx, y: g.view.y + dy }));
    }
  }

  function onPointerEnd(e: PointerEvent<HTMLCanvasElement>) {
    pointers.current.delete(e.pointerId);
    startGesture();
  }

  // Draw
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx || !size.w || !size.h) return;
    const dpr = window.devicePixelRatio || 1;
    const W = Math.round(size.w * dpr);
    const H = Math.round(size.h * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }

    const pxToWorld = (x: number, y: number): Point => ({
      x: view.x + (x / W) * view.w,
      y: view.y + (1 - y / H) * view.h,
    });
    const worldToPx = (x: number, y: number): Point => ({
      x: ((x - view.x) / view.w) * W,
      y: H - ((y - view.y) / view.h) * H,
    });

    // Region shading: for each pixel row, binary-search the first column that reaches the target
    const img = ctx.createImageData(W, H);
    const reaches = (x: number, y: number) => {
      const w = pxToWorld(x, y);
      const score = computeScore(w.x, w.y);
      return target !== null && score !== null && score >= target;
    };
    const cutoffs: number[] = [];
    for (let y = 0; y < H; y++) {
      let lo = 0;
      let hi = W;
      while (target !== null && lo < hi) {
        const mid = (lo + hi) >> 1;
        if (reaches(mid, y)) hi = mid;
        else lo = mid + 1;
      }
      const cutoff = lo;
      cutoffs.push(cutoff);
      for (let x = 0; x < W; x++) {
        const c = target === null ? NO_TARGET : x < cutoff ? MISS : REACH;
        const i = (y * W + x) * 4;
        img.data[i] = c[0];
        img.data[i + 1] = c[1];
        img.data[i + 2] = c[2];
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Grid
    const gaps = [100, 50, 20, 10, 5, 2, 1, 0.5, 0.1, 0.05, 0.01];
    const xGap = gaps.findLast((g) => g >= view.w / 8) ?? 100;
    const yGap = gaps.findLast((g) => g >= view.h / 6) ?? 100;
    const xTicks: number[] = [];
    for (let x = Math.ceil(view.x / xGap) * xGap; x <= view.x + view.w; x += xGap) xTicks.push(x);
    const yTicks: number[] = [];
    for (let y = Math.ceil(view.y / yGap) * yGap; y <= view.y + view.h; y += yGap) yTicks.push(y);
    const isMajor = (v: number) => Math.abs(v) < 1e-9 || Math.abs(v - 100) < 1e-9;

    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    for (const x of xTicks) {
      const px = worldToPx(x, 0).x;
      ctx.lineWidth = (isMajor(x) ? 3 : 1) * dpr;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, H);
      ctx.stroke();
    }
    for (const y of yTicks) {
      const py = worldToPx(0, y).y;
      ctx.lineWidth = (isMajor(y) ? 3 : 1) * dpr;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(W, py);
      ctx.stroke();
    }

    // Boundary, drawn after the grid so grid lines don't cover it. Stroking a path through each row's cutoff
    // keeps the line equally thick at any slope; steps along the canvas's left or right side aren't boundary.
    if (target !== null) {
      ctx.strokeStyle = `rgb(${EDGE.join(",")})`;
      ctx.lineWidth = 2 * dpr;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let y = 1; y < H; y++) {
        const a = cutoffs[y - 1];
        const b = cutoffs[y];
        if ((a === 0 && b === 0) || (a === W && b === W)) continue;
        ctx.moveTo(a, y - 0.5);
        ctx.lineTo(b, y + 0.5);
      }
      ctx.stroke();
    }

    // Grid labels, drawn last so neither the grid nor the boundary covers them
    const font = getComputedStyle(canvas).fontFamily || "sans-serif";
    ctx.font = `500 ${12 * dpr}px ${font}`;
    ctx.fillStyle = "#4B5563";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    for (const x of xTicks) ctx.fillText(`${round(x)}`, worldToPx(x, 0).x, H - 4 * dpr);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (const y of yTicks) {
      const py = worldToPx(0, y).y;
      if (py > 16 * dpr && py < H - 20 * dpr) ctx.fillText(`${round(y)}`, 6 * dpr, py);
    }

    // Pointer marker + (mouse only) tooltip card
    if (hover) {
      const hx = hover.x * dpr;
      const hy = hover.y * dpr;
      ctx.fillStyle = "#111827";
      ctx.beginPath();
      ctx.arc(hx, hy, 5 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2 * dpr;
      ctx.stroke();

      if (hoverIsMouse) {
        const w = pxToWorld(hx, hy);
        const s = computeScore(w.x, w.y);
        const line1 = `${xName ?? "X"} ${round(w.x)}%${yName ? `, ${yName} ${round(w.y)}%` : ""}`;
        const line2 = `Course grade ${s === null ? "N/A" : `${floor(s)}%`}`;
        ctx.font = `600 ${12 * dpr}px ${font}`;
        const tw = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width) + 20 * dpr;
        const th = 42 * dpr;
        let bx = hx + 14 * dpr;
        let by = hy - th - 10 * dpr;
        if (bx + tw > W) bx = hx - tw - 14 * dpr;
        if (by < 0) by = hy + 14 * dpr;
        ctx.shadowColor = "rgba(0,0,0,0.15)";
        ctx.shadowBlur = 12 * dpr;
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, th, 8 * dpr);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#111827";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(line1, bx + 10 * dpr, by + 7 * dpr);
        ctx.font = `400 ${12 * dpr}px ${font}`;
        ctx.fillText(line2, bx + 10 * dpr, by + 23 * dpr);
      }
    }
  }, [view, size, hover, hoverIsMouse, computeScore, target, xName, yName]);

  const hoverWorld = hover && size.w ? toWorld(hover) : null;
  const hoverScore = hoverWorld ? computeScore(hoverWorld.x, hoverWorld.y) : null;

  return (
    <div className={styles.chartBlock}>
      <div className={styles.canvasWrap}>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          aria-label="What-if chart. Blue areas reach your target grade; orange areas don't."
          role="img"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") setHover(null);
          }}
        />
        <button className={`btn ${styles.reset}`} onClick={() => setView(HOME)}>
          <ResetIcon size={14} /> Reset view
        </button>
      </div>
      <div className={styles.axisNames}>
        <span>↑ {yName ?? "—"}</span>
        <span>{xName ?? "—"} →</span>
      </div>
      {!hoverIsMouse && hoverWorld && (
        <p className={styles.readout}>
          <b>
            {xName} {round(hoverWorld.x)}%{yName ? `, ${yName} ${round(hoverWorld.y)}%` : ""}
          </b>{" "}
          → course grade <b className="mono">{hoverScore === null ? "N/A" : `${floor(hoverScore)}%`}</b>
        </p>
      )}
    </div>
  );
}

/** The score each ungraded item gets when it isn't on an axis and has no saved slider value. */
const DEFAULT_SLIDER = 80;

interface WhatIfProps {
  root: Group;
  target: number | null;
  settings: WhatIfSettings;
  onSettingsChange: (settings: WhatIfSettings) => void;
}

export function WhatIf({ root, target, settings, onSettingsChange }: WhatIfProps) {
  const items = useMemo(() => ungradedItems(root), [root]);
  const nameOf = (id: number | null) => items.find((item) => item.id === id)?.name;

  // Use the saved axes while those items are still ungraded, and fill any gap with the first other ungraded item
  const isUngraded = (id: number | null) => items.some((item) => item.id === id);
  const xAxis = isUngraded(settings.xAxis) ? settings.xAxis : (items.find((item) => item.id !== settings.yAxis)?.id ?? null);
  const yAxis =
    isUngraded(settings.yAxis) && settings.yAxis !== xAxis ? settings.yAxis : (items.find((item) => item.id !== xAxis)?.id ?? null);
  const others = items.filter((item) => item.id !== xAxis && item.id !== yAxis);
  const sliderValue = useCallback((id: number) => settings.sliders[id] ?? DEFAULT_SLIDER, [settings.sliders]);

  const computeScore = useCallback(
    (x: number, y: number) => {
      const env = new Map(items.map((item) => [item.id, sliderValue(item.id)]));
      if (xAxis !== null) env.set(xAxis, x);
      if (yAxis !== null) env.set(yAxis, y);
      return calculateScore(root, true, env);
    },
    [items, sliderValue, xAxis, yAxis, root]
  );

  function setSlider(id: number, value: number) {
    // Keep only items that are still ungraded, so old values don't pile up in the saved course
    const sliders = Object.fromEntries(
      others.filter((item) => item.id in settings.sliders).map((item) => [item.id, settings.sliders[item.id]])
    );
    onSettingsChange({ ...settings, sliders: { ...sliders, [id]: value } });
  }

  return (
    <section className={`card ${styles.section}`} aria-labelledby="whatIfTitle">
      <div className={styles.chartCol}>
        <h2 id="whatIfTitle">What if?</h2>
        {items.length === 0 ? (
          <p className={styles.sub}>Every item is graded, so there's nothing left to try out.</p>
        ) : (
          <>
            <p className={styles.sub}>
              Pick ungraded items for each axis.{" "}
              {target === null ? (
                <>Set a target grade to shade the combinations that reach it. </>
              ) : (
                <>
                  <span className={styles.reachKey}>Blue</span> combinations reach your target;{" "}
                  <span className={styles.missKey}>orange</span> ones don't.{" "}
                </>
              )}
              <span className={styles.desktopHint}>Drag to pan, scroll to zoom.</span>
              <span className={styles.mobileHint}>Drag to explore, pinch to zoom.</span>
            </p>
            <ScoreChart computeScore={computeScore} target={target} xName={nameOf(xAxis)} yName={nameOf(yAxis)} />
          </>
        )}
      </div>

      {items.length > 0 && (
        <div className={styles.controls}>
          <div className={styles.axes}>
            <label>
              X axis
              <select
                className="input"
                value={xAxis ?? ""}
                onChange={(e) => onSettingsChange({ ...settings, xAxis: Number(e.target.value), yAxis })}
              >
                <option disabled value="">
                  None
                </option>
                {items
                  .filter((item) => item.id !== yAxis)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </label>
            <button
              className={`btn ${styles.swap}`}
              aria-label="Swap axes"
              onClick={() => onSettingsChange({ ...settings, xAxis: yAxis, yAxis: xAxis })}
            >
              <SwapIcon size={16} />
              <span className={styles.swapText}>Swap</span>
            </button>
            <label>
              Y axis
              <select
                className="input"
                value={yAxis ?? ""}
                onChange={(e) => onSettingsChange({ ...settings, xAxis, yAxis: Number(e.target.value) })}
              >
                <option disabled value="">
                  None
                </option>
                {items
                  .filter((item) => item.id !== xAxis)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>

          {others.length > 0 && (
            <div className={styles.sliders}>
              <div className={styles.slidersTitle}>Other ungraded items</div>
              {others.map(({ id, name, possible }) => {
                const pct = sliderValue(id);
                return (
                  <label key={id} className={styles.slider}>
                    <span>{name}</span>
                    <span className={styles.sliderRow}>
                      <input
                        type="range"
                        min={0}
                        max={possible}
                        step={possible >= 20 ? 1 : 0.5}
                        value={Math.min(possible, (pct / 100) * possible)}
                        onChange={(e) => setSlider(id, (parseFloat(e.target.value) / possible) * 100)}
                      />
                      <b className="mono">
                        {round((pct / 100) * possible)}/{possible}
                      </b>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
