/** Kept free for the "+N more" button when not every tab fits, in pixels. */
export const MORE_BUTTON_WIDTH = 120;

/**
 * Which tabs to show, by index: as many as fit from the left, always including the active one.
 * `activeIdx` is -1 when there's no active tab.
 */
export function fitTabs(widths: number[], available: number, activeIdx: number): Set<number> {
  const total = widths.reduce((a, b) => a + b, 0);
  const room = total > available ? available - MORE_BUTTON_WIDTH : available;
  const visible = new Set<number>();
  let used = 0;
  if (activeIdx >= 0) {
    visible.add(activeIdx);
    used = widths[activeIdx];
  }
  for (let i = 0; i < widths.length; i++) {
    if (i === activeIdx) continue;
    if (used + widths[i] > room) break;
    used += widths[i];
    visible.add(i);
  }
  return visible;
}
