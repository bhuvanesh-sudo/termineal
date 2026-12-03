import { expect, test } from "vitest";
import { blurPx } from "./wallpaper";

test("blur percent maps to pixels, 100% = 40px, clamped", () => {
  expect(blurPx(0)).toBe(0);
  expect(blurPx(50)).toBe(20);
  expect(blurPx(100)).toBe(40);
  expect(blurPx(250)).toBe(40);
  expect(blurPx(-5)).toBe(0);
});

import { coverRect, placement, renderSize } from "./wallpaper";

test("the picture covers the whole screen without stretching, with extra edge when blurred", () => {
  const r = coverRect(4000, 2000, 1920, 1080, 0);
  expect(r.w / r.h).toBeCloseTo(2, 5); // aspect kept
  expect(r.h).toBeCloseTo(1080, 5); // fills the height
  expect(r.x).toBeCloseTo((1920 - 2160) / 2, 5); // centred
  const b = coverRect(4000, 2000, 1920, 1080, 30);
  expect(b.x).toBeLessThanOrEqual(-30);
  expect(b.y).toBeLessThanOrEqual(-30);
  expect(b.x + b.w).toBeGreaterThanOrEqual(1920 + 30);
  expect(b.y + b.h).toBeGreaterThanOrEqual(1080 + 30);
  expect(b.w / b.h).toBeCloseTo(2, 5);
});

test("the window shows the part of the picture behind it", () => {
  // window at physical (500, 300) on a monitor at (0, 0) with 125% scaling
  expect(placement({ x: 500, y: 300 }, { x: 0, y: 0, scale: 1.25 })).toEqual({ x: 400, y: 240 });
  // second monitor to the right; maximised windows sit slightly off the edge
  expect(placement({ x: 1912, y: -8 }, { x: 1920, y: 0, scale: 1 })).toEqual({ x: -8, y: -8 });
});

test("render size follows the screen and pixel density, capped for memory", () => {
  expect(renderSize(1920, 1080, 1)).toEqual({ w: 1920, h: 1080 });
  expect(renderSize(1536, 864, 1.25)).toEqual({ w: 1920, h: 1080 });
  const big = renderSize(2560, 1440, 2); // 5120 wide → capped
  expect(big.w).toBe(3840);
  expect(big.h).toBe(2160);
});
