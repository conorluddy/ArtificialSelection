import { describe, expect, test } from "vitest";
import { placePopover, rectBetween, scaleForZoom } from "./regionGeometry";

const popover = { widthPx: 372, heightPx: 400 };
const container = { widthPx: 1200, heightPx: 700 };

function overlaps(a: { xPx: number; widthPx: number }, popoverX: number): boolean {
  return popoverX < a.xPx + a.widthPx && popoverX + popover.widthPx > a.xPx;
}

describe("regionGeometry", () => {
  test("the popover sits to the right of a region with room there", () => {
    const region = { xPx: 100, yPx: 100, widthPx: 200, heightPx: 100 };
    expect(placePopover(region, popover, container)).toEqual({ xPx: 312, yPx: 100 });
  });

  test("the popover flips left of a region near the right edge, never covering it", () => {
    const region = { xPx: 900, yPx: 100, widthPx: 250, heightPx: 100 };
    const position = placePopover(region, popover, container);
    expect(overlaps(region, position.xPx)).toBe(false);
    expect(position.xPx).toBeLessThan(region.xPx);
  });

  test("a region drawn backwards is the same rectangle, clamped to the artwork", () => {
    const artwork = { widthPx: 800, heightPx: 1000 };
    expect(rectBetween({ xPx: 500, yPx: 50 }, { xPx: -20, yPx: 10 }, 0.5, artwork)).toEqual({
      xPx: 0,
      yPx: 20,
      widthPx: 800,
      heightPx: 80,
    });
  });

  test("fit never enlarges a small design past 100%", () => {
    expect(scaleForZoom("fit", { widthPx: 100, heightPx: 100 }, { widthPx: 1000, heightPx: 1000 })).toBe(1);
  });
});
