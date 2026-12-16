import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type PointerEvent, type SetStateAction } from "react";
import type { Category, WhatIfData } from "../../types";
import { calculateScore, extractUnknowns, floor, round } from "../../lib/scoreUtil";
import { ResetIcon, SwapIcon } from "../Icons";
import styles from "./WhatIf.module.css";

type MaybeWhatIfData = WhatIfData | null | undefined;
type MaybeUnknown = Category | null | undefined;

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

interface ChartProps {
  computeScore: (x: number, y: number) => number | null;
  desiredScore: number | null;
  xName?: string;
  yName?: string;
}

function ScoreChart({ computeScore, desiredScore, xName, yName }: ChartProps) {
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
      // Comparisons with null behave as they always have (null acts like 0)
      return (computeScore(w.x, w.y) as number) >= (desiredScore as number);
    };
    for (let y = 0; y < H; y++) {
      let lo = 0;
      let hi = W;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (reaches(mid, y)) hi = mid;
        else lo = mid + 1;
      }
      const cut = lo;
      for (let x = 0; x < W; x++) {
        const edge = cut > 0 && cut < W && Math.abs(x - cut) <= dpr;
        const c = edge ? EDGE : x < cut ? MISS : REACH;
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
    const font = getComputedStyle(canvas).fontFamily || "sans-serif";
    ctx.font = `500 ${12 * dpr}px ${font}`;
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.fillStyle = "#4B5563";

    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    for (let x = Math.ceil(view.x / xGap) * xGap; x <= view.x + view.w; x += xGap) {
      const px = worldToPx(x, 0).x;
      ctx.lineWidth = (Math.abs(x) < 1e-9 || Math.abs(x - 100) < 1e-9 ? 3 : 1) * dpr;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, H);
      ctx.stroke();
      ctx.fillText(`${round(x)}`, px, H - 4 * dpr);
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (let y = Math.ceil(view.y / yGap) * yGap; y <= view.y + view.h; y += yGap) {
      const py = worldToPx(0, y).y;
      ctx.lineWidth = (Math.abs(y) < 1e-9 || Math.abs(y - 100) < 1e-9 ? 3 : 1) * dpr;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(W, py);
      ctx.stroke();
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
  }, [view, size, hover, hoverIsMouse, computeScore, desiredScore, xName, yName]);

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

interface WhatIfProps {
  desiredScore: number | null;
  gradeData: Category;
  whatIfData: MaybeWhatIfData;
  setWhatIfData: Dispatch<SetStateAction<MaybeWhatIfData>>;
}

export default function WhatIf({ desiredScore, gradeData, whatIfData, setWhatIfData }: WhatIfProps) {
  const unknowns = useMemo(() => extractUnknowns(gradeData), [gradeData]);
  const [unknownX, setUnknownX] = useState<MaybeUnknown>(null);
  const [unknownY, setUnknownY] = useState<MaybeUnknown>(null);
  const [envSliderValues, setEnvSliderValues] = useState(
    unknowns.reduce<Record<string, number>>((total, current) => ({ ...total, [current.name]: 80 }), {})
  );
  const [loaded, setLoaded] = useState(false);

  // If whatIfData is given, restore the axes and sliders on load
  useEffect(() => {
    if (!loaded) {
      if (whatIfData) {
        setUnknownX(whatIfData.unknownX);
        setUnknownY(whatIfData.unknownY);
        setEnvSliderValues(whatIfData.envSliderValues);
      } else {
        setUnknownX(unknowns[0] ?? null);
        setUnknownY(unknowns[1] ?? null);
      }
      setLoaded(true);
    }
  }, [whatIfData, loaded, unknowns]);

  // Keep the axes and sliders in step with the ungraded items
  useEffect(() => {
    if (!loaded) return;
    if (unknowns.length === 1 && !unknownX && !unknownY) {
      setUnknownX(unknowns[0]);
      return;
    }
    setUnknownX((prevX) => {
      if (unknowns.map((u) => u.name).includes(prevX?.name as string)) return prevX;
      return unknowns.find((u) => u.name !== unknownY?.name) ?? null;
    });
    setUnknownY((prevY) => {
      if (unknowns.map((u) => u.name).includes(prevY?.name as string)) return prevY;
      return unknowns.find((u) => u.name !== unknownX?.name) ?? null;
    });
    setEnvSliderValues((prev) => {
      const sliderValues = unknowns.reduce<Record<string, number>>((total, current) => ({ ...total, [current.name]: 80 }), {});
      for (const key of Object.keys(sliderValues)) {
        if (key in prev) sliderValues[key] = prev[key];
      }
      return sliderValues;
    });
  }, [unknowns, unknownX, unknownY, loaded]);

  // Report changes upward so they are saved with the course
  useEffect(() => {
    setWhatIfData({ unknownX, unknownY, envSliderValues });
  }, [unknownX, unknownY, envSliderValues, setWhatIfData]);

  const computeScore = useCallback(
    (x: number, y: number) => {
      const env = { ...envSliderValues };
      if (unknownX) env[unknownX.name] = x;
      if (unknownY) env[unknownY.name] = y;
      return calculateScore(gradeData, true, env);
    },
    [envSliderValues, unknownX, unknownY, gradeData]
  );

  const others = unknowns.filter((v) => v.name !== unknownX?.name && v.name !== unknownY?.name);

  return (
    <section className={`card ${styles.section}`} aria-labelledby="whatIfTitle">
      <div className={styles.chartCol}>
        <h2 id="whatIfTitle">What if?</h2>
        {unknowns.length === 0 ? (
          <p className={styles.sub}>Every item is graded, so there's nothing left to try out.</p>
        ) : (
          <>
            <p className={styles.sub}>
              Pick ungraded items for each axis. <span className={styles.reachKey}>Blue</span> combinations reach your
              target; <span className={styles.missKey}>orange</span> ones don't.{" "}
              <span className={styles.desktopHint}>Drag to pan, scroll to zoom.</span>
              <span className={styles.mobileHint}>Drag to explore, pinch to zoom.</span>
            </p>
            <ScoreChart
              computeScore={computeScore}
              desiredScore={desiredScore}
              xName={unknownX?.name}
              yName={unknownY?.name}
            />
          </>
        )}
      </div>

      {unknowns.length > 0 && (
        <div className={styles.controls}>
          <div className={styles.axes}>
            <label>
              X axis
              <select
                className="input"
                value={unknownX?.name ?? ""}
                onChange={(e) => setUnknownX(unknowns.find((u) => u.name === e.target.value))}
              >
                <option disabled value="">
                  None
                </option>
                {unknowns
                  .filter((u) => u.name !== unknownY?.name)
                  .map((u) => (
                    <option key={u.name} value={u.name}>
                      {u.name}
                    </option>
                  ))}
              </select>
            </label>
            <button
              className={`btn ${styles.swap}`}
              aria-label="Swap axes"
              onClick={() => {
                setUnknownX(unknownY);
                setUnknownY(unknownX);
              }}
            >
              <SwapIcon size={16} />
              <span className={styles.swapText}>Swap</span>
            </button>
            <label>
              Y axis
              <select
                className="input"
                value={unknownY?.name ?? ""}
                onChange={(e) => setUnknownY(unknowns.find((u) => u.name === e.target.value))}
              >
                <option disabled value="">
                  None
                </option>
                {unknowns
                  .filter((u) => u.name !== unknownX?.name)
                  .map((u) => (
                    <option key={u.name} value={u.name}>
                      {u.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>

          {others.length > 0 && (
            <div className={styles.sliders}>
              <div className={styles.slidersTitle}>Other ungraded items</div>
              {others.map((u) => {
                const denom = u.pointsDenom ?? 100;
                const pct = envSliderValues[u.name] ?? 80;
                return (
                  <label key={u.name} className={styles.slider}>
                    <span>{u.name}</span>
                    <span className={styles.sliderRow}>
                      <input
                        type="range"
                        min={0}
                        max={denom}
                        step={denom >= 20 ? 1 : 0.5}
                        value={Math.min(denom, (pct / 100) * denom)}
                        onChange={(e) =>
                          setEnvSliderValues((prev) => ({ ...prev, [u.name]: (parseFloat(e.target.value) / denom) * 100 }))
                        }
                      />
                      <b className="mono">
                        {round((pct / 100) * denom)}/{denom}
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
