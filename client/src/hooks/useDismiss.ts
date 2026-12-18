import { useEffect, useRef, type RefObject } from "react";

/**
 * While `open`, calls `onDismiss` when the user presses Escape or presses anywhere outside `ref`,
 * the way a menu or popover closes.
 */
export default function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, onDismiss: () => void) {
  // The latest callback, so passing an inline function doesn't re-add the listeners on every render
  const dismiss = useRef(onDismiss);
  useEffect(() => {
    dismiss.current = onDismiss;
  });

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) dismiss.current();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") dismiss.current();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [ref, open]);
}
