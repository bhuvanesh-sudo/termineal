// Applies the look: wallpaper, light/dark from its brightness, accent, glass.
import type { App } from "../app";
import type { Settings } from "../backend";
import type { TerminalView } from "../term/terminal-view";
import { extractAccent } from "./accent";
import { ANSI_DARK, ANSI_LIGHT, withAccentSlot } from "./ansi";
import { blend, effectivePanelAlpha, ensureContrast, FG, hexToRgb, MIN_CONTRAST, onWallpaperInk, PANEL, pickTheme, type Theme, type WallpaperStats } from "./color";
import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { placement, prepareWallpaper } from "./wallpaper";

interface Look {
  theme: Theme;
  accent: string;
}

export function applyLook(settings: Settings, stats: WallpaperStats, image: ImageData | null, views: TerminalView[]): Look {
  // The built-in gradient is designed for dark glass; auto theme follows the owner's own picture.
  const theme: Theme = !settings.autoTheme ? settings.manualTheme : settings.wallpaper ? pickTheme(stats.avgLuminance) : "dark";
  const raw = settings.accentFromWallpaper && image ? extractAccent(image, settings.manualAccent) : settings.manualAccent;
  const accent = ensureContrast(raw, PANEL[theme], MIN_CONTRAST);
  const alpha = effectivePanelAlpha(settings.panelOpacity, theme, stats);
  const [pr, pg, pb] = hexToRgb(PANEL[theme]);
  const [fr, fg, fb] = hexToRgb(FG[theme]);
  const root = document.documentElement.style;
  root.setProperty("--panel-rgb", `${pr}, ${pg}, ${pb}`);
  root.setProperty("--panel-alpha", String(alpha));
  root.setProperty("--fg", FG[theme]);
  root.setProperty("--fg-dim", `rgba(${fr}, ${fg}, ${fb}, 0.66)`);
  root.setProperty("--accent", accent);
  // For text drawn straight on the wallpaper (start screen heading), which
  // must contrast with the picture rather than with the glass.
  root.setProperty("--on-wall", onWallpaperInk(stats));
  // Large text needs 3:1 (the start screen's ❯_ mark).
  root.setProperty("--accent-on-wall", ensureContrast(raw, stats.avg, 3));
  root.setProperty("--on-accent", PANEL[theme]);
  root.setProperty("--bar-bg", `rgba(${pr}, ${pg}, ${pb}, ${Math.max(alpha, 0.85)})`);
  root.setProperty("--card-bg", `rgba(${pr}, ${pg}, ${pb}, 0.92)`);
  root.setProperty("--line", `rgba(${fr}, ${fg}, ${fb}, 0.12)`);
  root.setProperty("--hover", `rgba(${fr}, ${fg}, ${fb}, 0.08)`);
  // One scrollbar look everywhere: the terminal's own and every list/panel.
  const thumb = { rest: `rgba(${fr}, ${fg}, ${fb}, 0.22)`, hover: `rgba(${fr}, ${fg}, ${fb}, 0.38)`, active: `rgba(${fr}, ${fg}, ${fb}, 0.5)` };
  root.setProperty("--scroll-thumb", thumb.rest);
  root.setProperty("--scroll-thumb-hover", thumb.hover);
  root.setProperty("--scroll-thumb-active", thumb.active);
  document.body.dataset.theme = theme;
  // Fully transparent, but carrying the colour the text really sits on
  // (glass over the wallpaper), so xterm's contrast adjustment and glyph
  // smoothing work against the real background.
  const behind = blend(PANEL[theme], stats.avg, alpha);
  const xtheme = withAccentSlot(
    {
      ...(theme === "dark" ? ANSI_DARK : ANSI_LIGHT),
      cursor: accent,
      background: `${behind}00`,
      scrollbarSliderBackground: thumb.rest,
      scrollbarSliderHoverBackground: thumb.hover,
      scrollbarSliderActiveBackground: thumb.active,
    },
    accent,
  );
  for (const v of views) v.setTheme(xtheme, MIN_CONTRAST);
  return { theme, accent };
}

interface ScreenInfo {
  /** Screen size in CSS px. */
  w: number;
  h: number;
  /** The window's top-left corner on that screen, in CSS px. */
  at: { x: number; y: number };
}

async function screenInfo(): Promise<ScreenInfo> {
  try {
    const [mon, pos] = await Promise.all([currentMonitor(), getCurrentWindow().innerPosition()]);
    if (mon) {
      const scale = mon.scaleFactor;
      return {
        w: Math.round(mon.size.width / scale),
        h: Math.round(mon.size.height / scale),
        at: placement(pos, { x: mon.position.x, y: mon.position.y, scale }),
      };
    }
  } catch {
    // Not running in Tauri (e.g. a browser preview): use the DOM's view.
  }
  return { w: screen.width, h: screen.height, at: { x: window.screenX, y: window.screenY } };
}

export function installLook(app: App): { refresh: () => Promise<void> } {
  const el = document.querySelector<HTMLElement>(".wallpaper")!;
  let last: { stats: WallpaperStats; image: ImageData } | null = null;
  let rendered: { w: number; h: number } | null = null;
  let running: Promise<void> | null = null;
  let again = false;

  function position(info: ScreenInfo) {
    el.style.backgroundPosition = `${-info.at.x}px ${-info.at.y}px`;
  }

  async function refresh() {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        const s = app.settings();
        const info = await screenInfo();
        const { url, stats, image } = await prepareWallpaper(s.wallpaper, s.wallpaperBlur, info.w, info.h);
        // The picture is screen-sized; the window shows the part behind it.
        el.style.background = `url(${url}) no-repeat`;
        el.style.backgroundSize = `${info.w}px ${info.h}px`;
        position(info);
        rendered = { w: info.w, h: info.h };
        last = { stats, image };
        applyLook(s, stats, image, app.allViews());
      } while (again);
    })();
    try {
      await running;
    } finally {
      running = null;
    }
  }

  // Moving or resizing only slides the picture (cheap); moving to a screen
  // of a different size re-renders it.
  let queued = false;
  function follow() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(async () => {
      queued = false;
      const info = await screenInfo();
      if (!rendered || info.w !== rendered.w || info.h !== rendered.h) void refresh();
      else position(info);
    });
  }
  window.addEventListener("resize", follow);
  try {
    const win = getCurrentWindow();
    void win.onMoved(follow);
    void win.onResized(follow);
    void win.onScaleChanged(() => void refresh());
  } catch {
    // Browser preview: the DOM resize event is enough.
  }

  const prev = app.hooks.onViewCreated;
  app.hooks.onViewCreated = (v) => {
    prev?.(v);
    if (last) applyLook(app.settings(), last.stats, last.image, [v]);
  };

  return { refresh };
}
