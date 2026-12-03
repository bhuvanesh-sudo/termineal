// Draws the wallpaper (pre-blurred, once per change) and measures it.
import { backend } from "../backend";
import { luminanceOfRgb, rgbToHex, type WallpaperStats } from "./color";

let lastUrl: string | null = null;

async function loadImage(path: string): Promise<HTMLImageElement> {
  const bytes = await backend.wallpaperRead(path);
  const url = URL.createObjectURL(new Blob([bytes]));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function drawDefault(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const lin = ctx.createLinearGradient(0, 0, w * 0.35, h);
  lin.addColorStop(0, "#181214");
  lin.addColorStop(0.6, "#1c1622");
  lin.addColorStop(1, "#0e0c12");
  ctx.fillStyle = lin;
  ctx.fillRect(0, 0, w, h);
  const radial = (x: number, y: number, r: number, color: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };
  radial(w * 0.8, h * 0.1, Math.max(w, h) * 0.5, "#8a4a2f");
  radial(w * 0.1, h * 0.7, Math.max(w, h) * 0.55, "#40305f");
}

function statsOf(canvas: HTMLCanvasElement): WallpaperStats {
  const small = document.createElement("canvas");
  small.width = 64;
  small.height = 64;
  const sctx = small.getContext("2d")!;
  sctx.drawImage(canvas, 0, 0, 64, 64);
  const d = sctx.getImageData(0, 0, 64, 64).data;
  const px: { r: number; g: number; b: number; l: number }[] = [];
  let sr = 0, sg = 0, sb = 0, sl = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const l = luminanceOfRgb(r, g, b);
    px.push({ r, g, b, l });
    sr += r;
    sg += g;
    sb += b;
    sl += l;
  }
  const n = px.length;
  px.sort((a, b) => a.l - b.l);
  const tenth = Math.max(1, Math.floor(n / 10));
  const avgOf = (arr: typeof px) =>
    rgbToHex(arr.reduce((s, p) => s + p.r, 0) / arr.length, arr.reduce((s, p) => s + p.g, 0) / arr.length, arr.reduce((s, p) => s + p.b, 0) / arr.length);
  return { avg: rgbToHex(sr / n, sg / n, sb / n), avgLuminance: sl / n, p10: avgOf(px.slice(0, tenth)), p90: avgOf(px.slice(n - tenth)) };
}

/** Where to draw an image so it covers a box without stretching, centred.
 * `pad` extends it past every edge so a blur has real pixels to sample
 * there (otherwise the edges fade). */
export function coverRect(imgW: number, imgH: number, boxW: number, boxH: number, pad: number): { x: number; y: number; w: number; h: number } {
  const scale = Math.max((boxW + 2 * pad) / imgW, (boxH + 2 * pad) / imgH);
  const w = imgW * scale;
  const h = imgH * scale;
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
}

/** The window's top-left corner within its monitor, in CSS pixels. */
export function placement(windowPhysical: { x: number; y: number }, monitor: { x: number; y: number; scale: number }): { x: number; y: number } {
  return {
    x: Math.round((windowPhysical.x - monitor.x) / monitor.scale),
    y: Math.round((windowPhysical.y - monitor.y) / monitor.scale),
  };
}

const MAX_RENDER_SIDE = 3840;

/** Canvas size for a screen of `w`×`h` CSS px: sharp on high-DPI screens, capped for memory. */
export function renderSize(w: number, h: number, dpr: number): { w: number; h: number } {
  const k = Math.min(dpr, MAX_RENDER_SIDE / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

/** 100% blur = 40 px. */
export function blurPx(blurPct: number): number {
  return Math.round(Math.max(0, Math.min(100, blurPct)) * 0.4);
}

/**
 * Renders the wallpaper once, sized to the whole screen (`screenW`×`screenH`
 * CSS px). The window then shows the part behind it, so resizing or
 * maximising never re-crops, re-scales or redraws anything. Stats describe the
 * whole picture, so the light/dark choice doesn't change as the window moves.
 */
export async function prepareWallpaper(
  src: string | null,
  blurPct: number,
  screenW: number,
  screenH: number,
): Promise<{ url: string; stats: WallpaperStats; image: ImageData }> {
  const size = renderSize(screenW, screenH, window.devicePixelRatio || 1);
  const k = size.w / screenW; // canvas pixels per CSS pixel
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, size.w);
  canvas.height = Math.max(1, size.h);
  const ctx = canvas.getContext("2d")!;
  const blur = blurPx(blurPct) * k;
  let img: HTMLImageElement | null = null;
  if (src) {
    try {
      img = await loadImage(src);
    } catch {
      img = null;
    }
  }
  if (blur > 0) ctx.filter = `blur(${blur}px)`;
  if (img) {
    const r = coverRect(img.naturalWidth, img.naturalHeight, canvas.width, canvas.height, blur * 2);
    ctx.drawImage(img, r.x, r.y, r.w, r.h);
  } else {
    drawDefault(ctx, canvas.width, canvas.height);
  }
  ctx.filter = "none";
  const stats = statsOf(canvas);
  const small = document.createElement("canvas");
  small.width = 64;
  small.height = 64;
  const sctx = small.getContext("2d")!;
  sctx.drawImage(canvas, 0, 0, 64, 64);
  const image = sctx.getImageData(0, 0, 64, 64);

  const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), "image/jpeg", 0.92));
  if (lastUrl) URL.revokeObjectURL(lastUrl);
  lastUrl = URL.createObjectURL(blob);
  return { url: lastUrl, stats, image };
}
