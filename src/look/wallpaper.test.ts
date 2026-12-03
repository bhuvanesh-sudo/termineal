import { expect, test } from "vitest";
import { blurPx } from "./wallpaper";

test("blur percent maps to pixels, 100% = 40px, clamped", () => {
  expect(blurPx(0)).toBe(0);
  expect(blurPx(50)).toBe(20);
  expect(blurPx(100)).toBe(40);
  expect(blurPx(250)).toBe(40);
  expect(blurPx(-5)).toBe(0);
});

import { blurForRender, coverRect, renderBox } from "./wallpaper";

test("a blurred edge still has picture to sample, so it doesn't fade", () => {
  const b = coverRect(4000, 2000, 1920, 960, 30);
  expect(b.x).toBeLessThanOrEqual(-30);
  expect(b.y).toBeLessThanOrEqual(-30);
  expect(b.x + b.w).toBeGreaterThanOrEqual(1920 + 30);
  expect(b.y + b.h).toBeGreaterThanOrEqual(960 + 30);
  expect(b.w / b.h).toBeCloseTo(2, 5); // never stretched
});

test("the picture is rendered once in its own proportions, not the window's", () => {
  expect(renderBox(6000, 4000, true)).toEqual({ w: 1920, h: 1280 }); // blurred: detail isn't needed
  expect(renderBox(6000, 4000, false)).toEqual({ w: 3840, h: 2560 }); // sharp: keep detail
  expect(renderBox(1280, 720, true)).toEqual({ w: 1280, h: 720 }); // never upscaled
  expect(renderBox(1080, 1920, true)).toEqual({ w: 1080, h: 1920 }); // portrait kept
});

test("blur is set relative to the picture, so it looks the same at every window size", () => {
  // 100% = 40 px on a 1920-wide render; half-size render gets half the radius
  expect(blurForRender(100, 1920)).toBe(40);
  expect(blurForRender(100, 960)).toBe(20);
  expect(blurForRender(50, 3840)).toBe(40);
  expect(blurForRender(0, 1920)).toBe(0);
});
