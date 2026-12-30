import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { HOME_VIEW, panBy, wheelScale, zoomAt, type Point, type Size, type View } from "../lib/viewport";

/** Where a pointer is, measured from the canvas's top left corner. */
function localPoint(canvas: HTMLCanvasElement, e: { clientX: number; clientY: number }): Point {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Lets the user move around a chart: drag to pan, and scroll or pinch to zoom. Spread `handlers` onto the canvas.
 * Everything is in CSS pixels. `size` is 0 by 0 until the canvas has been measured.
 */
export function usePanZoom(canvasRef: RefObject<HTMLCanvasElement | null>) {
  const [view, setView] = useState<View>(HOME_VIEW);
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  const [hover, setHover] = useState<Point | null>(null);
  const [hoverIsMouse, setHoverIsMouse] = useState(true);

  // The pointers that are down, and how things were when the last one went down or up. Each move is worked out
  // from that start, so rounding never adds up.
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{ view: View; points: Point[] } | null>(null);

  // Track the canvas's CSS size
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => {
      const rect = canvas.getBoundingClientRect();
      setSize({ w: rect.width, h: rect.height });
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [canvasRef]);

  // Wheel zoom around the cursor (needs a non-passive listener to stop page scroll)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const cursor = localPoint(canvas, e);
      setView((v) => zoomAt(v, wheelScale(e.deltaY), cursor, cursor, { w: rect.width, h: rect.height }));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [canvasRef]);

  function startGesture() {
    gesture.current = pointers.current.size ? { view, points: [...pointers.current.values()] } : null;
  }

  function onPointerDown(e: PointerEvent<HTMLCanvasElement>) {
    const point = localPoint(e.currentTarget, e);
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, point);
    setHover(point);
    setHoverIsMouse(e.pointerType === "mouse");
    startGesture();
  }

  function onPointerMove(e: PointerEvent<HTMLCanvasElement>) {
    const point = localPoint(e.currentTarget, e);
    setHover(point);
    setHoverIsMouse(e.pointerType === "mouse");
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, point);
    if (!gesture.current || !size.w) return;

    const { view: startView, points: start } = gesture.current;
    const now = [...pointers.current.values()];
    if (start.length >= 2 && now.length >= 2) {
      // Pinch: zoom by the change in finger distance
      const scale = distance(start[0], start[1]) / distance(now[0], now[1]);
      setView(zoomAt(startView, scale, midpoint(start[0], start[1]), midpoint(now[0], now[1]), size));
    } else if (start.length === 1) {
      setView(panBy(startView, point.x - start[0].x, point.y - start[0].y, size));
    }
  }

  function onPointerEnd(e: PointerEvent<HTMLCanvasElement>) {
    pointers.current.delete(e.pointerId);
    startGesture();
  }

  function onPointerLeave(e: PointerEvent<HTMLCanvasElement>) {
    // A finger leaves whenever it lifts; keep showing the last spot it touched
    if (e.pointerType === "mouse") setHover(null);
  }

  return {
    view,
    size,
    /** Where the pointer is, or was last when it's a finger. */
    hover,
    hoverIsMouse,
    resetView: () => setView(HOME_VIEW),
    handlers: { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd, onPointerLeave },
  };
}
