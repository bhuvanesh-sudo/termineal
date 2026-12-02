import { expect, test } from "vitest";
import { ANSI_DARK, ANSI_LIGHT } from "./ansi";
import { extractAccent } from "./accent";
import { blend, contrastRatio, effectivePanelAlpha, ensureContrast, FG, minPanelAlpha, onWallpaperInk, PANEL, pickTheme, relativeLuminance } from "./color";

test("luminance and contrast", () => {
  expect(relativeLuminance("#ffffff")).toBeCloseTo(1);
  expect(relativeLuminance("#000000")).toBeCloseTo(0);
  expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
  expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 0);
});

test("theme picks", () => {
  expect(pickTheme(relativeLuminance("#ffffff"))).toBe("dark");
  expect(pickTheme(relativeLuminance("#808080"))).toBe("dark");
  expect(pickTheme(relativeLuminance("#404040"))).toBe("light");
  expect(pickTheme(0)).toBe("light");
});

test("blend", () => {
  expect(blend("#ffffff", "#000000", 1)).toBe("#ffffff");
  expect(blend("#ffffff", "#000000", 0)).toBe("#000000");
  expect(blend("#ffffff", "#000000", 0.5)).toBe("#808080");
});

test("min panel alpha is minimal and sufficient", () => {
  const a = minPanelAlpha("light", "#000000");
  expect(contrastRatio(FG.light, blend(PANEL.light, "#000000", a))).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(FG.light, blend(PANEL.light, "#000000", a - 0.01))).toBeLessThan(4.5);
  const d = minPanelAlpha("dark", "#ffffff");
  expect(contrastRatio(FG.dark, blend(PANEL.dark, "#ffffff", d))).toBeGreaterThanOrEqual(4.5);
  expect(minPanelAlpha("dark", "#000000")).toBe(0);
});

test("effective alpha never goes below the user's choice or the floor", () => {
  const stats = { avg: "#777777", avgLuminance: 0.18, p10: "#101010", p90: "#f0f0f0" };
  expect(effectivePanelAlpha(0.9, "dark", stats)).toBe(0.9);
  expect(effectivePanelAlpha(0.1, "dark", stats)).toBe(minPanelAlpha("dark", "#f0f0f0"));
  expect(effectivePanelAlpha(0.1, "light", stats)).toBe(minPanelAlpha("light", "#101010"));
});

test("ansi palettes readable", () => {
  for (const [k, c] of Object.entries(ANSI_LIGHT))
    if (!["background", "cursorAccent", "selectionBackground"].includes(k))
      expect(contrastRatio(c as string, PANEL.light), k).toBeGreaterThanOrEqual(4.5);
  for (const [k, c] of Object.entries(ANSI_DARK))
    if (!["black", "background", "cursorAccent", "selectionBackground"].includes(k))
      expect(contrastRatio(c as string, PANEL.dark), k).toBeGreaterThanOrEqual(4.5);
});

function solid(hex: string, n = 32, grey = 0): ImageData {
  const data = new Uint8ClampedArray(n * n * 4);
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  for (let i = 0; i < n * n; i++) {
    const isGrey = i < grey;
    data.set(isGrey ? [128, 128, 128, 255] : [r, g, b, 255], i * 4);
  }
  return { data, width: n, height: n, colorSpace: "srgb" } as ImageData;
}

test("accent", () => {
  expect(extractAccent(solid("#e03030", 32, 300))).toMatch(/^#e[0-9a-f]3[0-9a-f]3[0-9a-f]$/);
  expect(extractAccent(solid("#808080"))).toBe("#ffb68a");
  expect(extractAccent(solid("#808080"), "#123456")).toBe("#123456");
});

test("ensureContrast keeps readable accents and fixes faint ones", () => {
  expect(ensureContrast("#ffb68a", PANEL.dark, 4.5)).toBe("#ffb68a");
  const fixed = ensureContrast("#ffb68a", PANEL.light, 4.5);
  expect(contrastRatio(fixed, PANEL.light)).toBeGreaterThanOrEqual(4.5);
  expect(fixed).not.toBe("#ffb68a");
});

test("text drawn straight on the wallpaper contrasts with the wallpaper, not the glass", () => {
  const stats = (avg: string) => ({ avg, avgLuminance: relativeLuminance(avg), p10: avg, p90: avg });
  expect(onWallpaperInk(stats("#14121c"))).toBe(FG.dark); // dark picture → light text
  expect(onWallpaperInk(stats("#e8e4d8"))).toBe(FG.light); // bright picture → dark text
  for (const bg of ["#14121c", "#e8e4d8", "#7a7a7a", "#3a5b8c"]) {
    expect(contrastRatio(onWallpaperInk(stats(bg)), bg)).toBeGreaterThanOrEqual(4.5);
  }
});

test("colour 99 (used by the styled prompt) becomes the accent; 16-98 keep xterm's defaults", async () => {
  const { withAccentSlot } = await import("./ansi");
  const t = withAccentSlot(ANSI_DARK, "#ffb68a");
  expect(t.extendedAnsi).toHaveLength(99 - 16 + 1);
  expect(t.extendedAnsi![99 - 16]).toBe("#ffb68a");
  expect(t.extendedAnsi![0]).toBe("#000000"); // 16
  expect(t.extendedAnsi![21 - 16]).toBe("#0000ff"); // 21
  expect(t.extendedAnsi![98 - 16]).toBe("#875fd7"); // 98
  expect(t.red).toBe(ANSI_DARK.red);
});
