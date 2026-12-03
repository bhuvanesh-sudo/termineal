// Terminal font settings → xterm options.

export const DEFAULT_FONT = "JetBrains Mono";
/** Built in, plus fonts that come with Windows / Windows Terminal. "Custom…" covers the rest. */
export const FONT_CHOICES = [DEFAULT_FONT, "Cascadia Code", "Cascadia Mono", "Consolas"];

export type LineSpacing = "compact" | "normal" | "relaxed";
const LINE_HEIGHT: Record<LineSpacing, number> = { compact: 1, normal: 1.1, relaxed: 1.25 };

export interface FontSettings {
  terminalFont: string;
  fontSize: number;
  lineSpacing: LineSpacing;
}

/** The chosen font first, then the built-in one, so a font that isn't installed falls back cleanly. */
export function terminalFont(s: FontSettings, compact: boolean): { fontFamily: string; fontSize: number; lineHeight: number } {
  const name = s.terminalFont.replace(/["';,\\]/g, "").replace(/\s+/g, " ").trim() || DEFAULT_FONT;
  const family = name === DEFAULT_FONT ? `"${DEFAULT_FONT}"` : `"${name}", "${DEFAULT_FONT}"`;
  return {
    fontFamily: `${family}, ui-monospace, monospace`,
    fontSize: compact ? s.fontSize - 1 : s.fontSize,
    lineHeight: LINE_HEIGHT[s.lineSpacing] ?? LINE_HEIGHT.normal,
  };
}

export const DEFAULT_FONT_SIZE = 13;

/** One px per step, kept within the settings' 10–20 range. */
export function zoomedSize(current: number, dir: "in" | "out" | "reset"): number {
  if (dir === "reset") return DEFAULT_FONT_SIZE;
  return Math.min(20, Math.max(10, current + (dir === "in" ? 1 : -1)));
}
