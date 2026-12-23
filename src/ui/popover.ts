/**
 * Placement helper for floating canvas UI (the quick value editor and the
 * right-click menu). All coordinates are in canvas-shell pixels.
 */

export interface Point2D {
  x: number;
  y: number;
}

export interface Size2D {
  w: number;
  h: number;
}

export type PopoverMode = "below" | "above" | "cursor";

function clamp(v: number, lo: number, hi: number): number {
  if (hi < lo) return lo;
  return Math.min(hi, Math.max(lo, v));
}

/**
 * Choose a top-left position for a popover of `size` inside `container`.
 *
 * - `below` / `above`: horizontally centred on `anchor`, and placed under or
 *   over it unless that would leave the container (then flipped).
 * - `cursor`: anchored like a context menu at the pointer, flipping left or
 *   up when the menu would run off the right or bottom edge.
 *
 * The result is always clamped so the popover stays inside the container with
 * `margin` pixels of breathing room, even when the container is smaller than
 * the popover.
 */
export function placePopover(
  anchor: Point2D,
  container: Size2D,
  size: Size2D,
  mode: PopoverMode,
  margin = 8,
  gap = 10
): Point2D {
  const maxX = Math.max(margin, container.w - size.w - margin);
  const maxY = Math.max(margin, container.h - size.h - margin);

  if (mode === "cursor") {
    let x = anchor.x + 2;
    let y = anchor.y + 2;
    if (x + size.w > container.w - margin) x = anchor.x - size.w - 2;
    if (y + size.h > container.h - margin) y = anchor.y - size.h - 2;
    return { x: clamp(x, margin, maxX), y: clamp(y, margin, maxY) };
  }

  const x = clamp(anchor.x - size.w / 2, margin, maxX);
  if (mode === "below") {
    const below = anchor.y + gap;
    const y = below + size.h <= container.h - margin ? below : anchor.y - gap - size.h;
    return { x, y: clamp(y, margin, maxY) };
  }
  // above
  const above = anchor.y - gap - size.h;
  const y = above >= margin ? above : anchor.y + gap;
  return { x, y: clamp(y, margin, maxY) };
}
