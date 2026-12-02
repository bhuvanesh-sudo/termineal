import { expect, test } from "vitest";
import { blurPx } from "./wallpaper";

test("blur percent maps to pixels, 100% = 40px, clamped", () => {
  expect(blurPx(0)).toBe(0);
  expect(blurPx(50)).toBe(20);
  expect(blurPx(100)).toBe(40);
  expect(blurPx(250)).toBe(40);
  expect(blurPx(-5)).toBe(0);
});
