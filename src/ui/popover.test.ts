import { describe, expect, it } from "vitest";
import { placePopover } from "./popover";

const container = { w: 800, h: 600 };
const size = { w: 260, h: 150 };

describe("placePopover", () => {
  it("centres a below-popover on its anchor", () => {
    const p = placePopover({ x: 400, y: 200 }, container, size, "below");
    expect(p).toEqual({ x: 270, y: 210 });
  });

  it("flips above when there is no room below", () => {
    const p = placePopover({ x: 400, y: 540 }, container, size, "below");
    expect(p.y).toBe(540 - 10 - 150);
    expect(p.y + size.h).toBeLessThan(container.h);
  });

  it("flips below when there is no room above", () => {
    const p = placePopover({ x: 400, y: 40 }, container, size, "above");
    expect(p.y).toBe(50);
  });

  it("clamps horizontally near either edge", () => {
    const left = placePopover({ x: 10, y: 200 }, container, size, "below");
    expect(left.x).toBe(8);
    const right = placePopover({ x: 790, y: 200 }, container, size, "below");
    expect(right.x).toBe(800 - 260 - 8);
  });

  it("opens a cursor menu down-right and flips it near the edges", () => {
    expect(placePopover({ x: 100, y: 100 }, container, size, "cursor")).toEqual({ x: 102, y: 102 });
    const flipped = placePopover({ x: 760, y: 580 }, container, size, "cursor");
    expect(flipped.x).toBe(760 - 260 - 2);
    expect(flipped.y).toBe(580 - 150 - 2);
  });

  it("never leaves the container even when it is smaller than the popover", () => {
    const tiny = { w: 200, h: 100 };
    const p = placePopover({ x: 100, y: 50 }, tiny, size, "below");
    expect(p).toEqual({ x: 8, y: 8 });
  });
});
