// Colour maths for the wallpaper-driven theme.

export type Theme = "dark" | "light";

/** Panel colours: "dark" = dark glass with light text, "light" = the opposite. */
export const PANEL: Record<Theme, string> = { dark: "#0e0b10", light: "#f0f6fa" };
export const FG: Record<Theme, string> = { dark: "#f1ece6", light: "#14202c" };
export const MIN_CONTRAST = 4.5;

export interface WallpaperStats {
  avg: string;
  avgLuminance: number;
  /** Colours of the darkest and brightest tenth of the picture. */
  p10: string;
  p90: string;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function luminanceOfRgb(r: number, g: number, b: number): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function relativeLuminance(hex: string): number {
  return luminanceOfRgb(...hexToRgb(hex));
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** `top` laid over `bottom` at `alpha` opacity. */
export function blend(top: string, bottom: string, alpha: number): string {
  const t = hexToRgb(top);
  const b = hexToRgb(bottom);
  return rgbToHex(...(t.map((v, i) => v * alpha + b[i] * (1 - alpha)) as [number, number, number]));
}

/** Bright picture → dark panels; dark picture → light panels. */
export function pickTheme(avgLuminance: number): Theme {
  return avgLuminance >= 0.18 ? "dark" : "light";
}

/** Smallest panel opacity (0.00–1.00) that keeps text readable over `worstRegion`. */
export function minPanelAlpha(theme: Theme, worstRegion: string): number {
  for (let i = 0; i <= 100; i++) {
    if (contrastRatio(FG[theme], blend(PANEL[theme], worstRegion, i / 100)) >= MIN_CONTRAST) return i / 100;
  }
  return 1;
}

export function effectivePanelAlpha(userAlpha: number, theme: Theme, stats: WallpaperStats): number {
  return Math.max(userAlpha, minPanelAlpha(theme, theme === "dark" ? stats.p90 : stats.p10));
}

/** Moves `color` toward black or white until it reaches `min` contrast on `bg`. */
export function ensureContrast(color: string, bg: string, min: number): string {
  if (contrastRatio(color, bg) >= min) return color;
  const target = relativeLuminance(bg) > 0.5 ? "#000000" : "#ffffff";
  for (let i = 1; i <= 100; i++) {
    const c = blend(target, color, i / 100);
    if (contrastRatio(c, bg) >= min) return c;
  }
  return target;
}

/** Text colour for things drawn straight on the wallpaper (not on glass):
 * light text on a dark picture, dark text on a bright one. */
export function onWallpaperInk(stats: WallpaperStats): string {
  const lightInk = FG.dark;
  const darkInk = FG.light;
  const best = contrastRatio(lightInk, stats.avg) >= contrastRatio(darkInk, stats.avg) ? lightInk : darkInk;
  // Mid-grey pictures: push the ink further the way it already leans
  // (dark toward black, light toward white) until it reads.
  if (contrastRatio(best, stats.avg) >= MIN_CONTRAST) return best;
  const target = best === darkInk ? "#000000" : "#ffffff";
  for (let i = 1; i <= 100; i++) {
    const c = blend(target, best, i / 100);
    if (contrastRatio(c, stats.avg) >= MIN_CONTRAST) return c;
  }
  return target;
}
