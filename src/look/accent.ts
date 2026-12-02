// Picks an accent colour out of the wallpaper.
import { rgbToHex } from "./color";

function hsl(r: number, g: number, b: number): { s: number; l: number } {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { s, l };
}

/**
 * Groups pixels into 4-bit-per-channel buckets, ignores greys and very dark or
 * very light pixels, and returns the average colour of the fullest bucket.
 */
export function extractAccent(img: ImageData, fallback = "#ffb68a"): string {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const { s, l } = hsl(r, g, b);
    if (s < 0.25 || l < 0.25 || l > 0.8) continue;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++;
    e.r += r;
    e.g += g;
    e.b += b;
    buckets.set(key, e);
  }
  let best: { n: number; r: number; g: number; b: number } | undefined;
  for (const e of buckets.values()) if (!best || e.n > best.n) best = e;
  return best ? rgbToHex(best.r / best.n, best.g / best.n, best.b / best.n) : fallback;
}
