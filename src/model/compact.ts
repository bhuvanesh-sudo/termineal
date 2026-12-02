// Layout rules for small windows (the normal case).

export const COMPACT_BELOW = 900;
/** Narrowest width a pane is still usable at. */
export const MIN_PANE_WIDTH = 380;

export function isCompact(widthPx: number): boolean {
  return widthPx < COMPACT_BELOW;
}

/** Side-by-side splits stack top/bottom when there isn't room for two panes. */
export function effectiveSplit(dir: "row" | "col", widthPx: number): "row" | "col" {
  return dir === "row" && widthPx < 2 * MIN_PANE_WIDTH ? "col" : dir;
}
