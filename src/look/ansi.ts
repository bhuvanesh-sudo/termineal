// Terminal colour sets. Light is tuned so every colour reads on a light panel.
import type { ITheme } from "@xterm/xterm";
import { FG } from "./color";

export const ANSI_DARK: ITheme = {
  foreground: FG.dark,
  background: "#00000000",
  cursor: FG.dark,
  cursorAccent: "#0e0b10",
  selectionBackground: "rgba(255, 182, 138, 0.3)",
  black: "#1d1a1f",
  red: "#f2777a",
  green: "#9be3b5",
  yellow: "#f2c879",
  blue: "#8ab4f8",
  magenta: "#d6a2f2",
  cyan: "#7fd6e0",
  white: "#e6e1dc",
  brightBlack: "#8a8390",
  brightRed: "#ff9a9c",
  brightGreen: "#b8f0c9",
  brightYellow: "#ffdf9e",
  brightBlue: "#aecbff",
  brightMagenta: "#e6c1fa",
  brightCyan: "#a6e8ef",
  brightWhite: "#ffffff",
};

export const ANSI_LIGHT: ITheme = {
  foreground: FG.light,
  background: "#00000000",
  cursor: FG.light,
  cursorAccent: "#f0f6fa",
  selectionBackground: "rgba(15, 107, 120, 0.25)",
  black: "#1f1d21",
  red: "#b3261e",
  green: "#1f7a3d",
  yellow: "#8a5a00",
  blue: "#1d4fa8",
  magenta: "#8a2f8f",
  cyan: "#0f6b78",
  white: "#5b5660",
  brightBlack: "#6b6470",
  brightRed: "#c9372c",
  brightGreen: "#1e7340",
  brightYellow: "#8f5f00",
  brightBlue: "#2a62c9",
  brightMagenta: "#a03ca6",
  brightCyan: "#0d6470",
  brightWhite: "#2b282e",
};

/** The styled prompt prints in 256-colour 99; the terminal maps that slot to the accent. */
export const ACCENT_SLOT = 99;

/** xterm's standard colour for 256-colour index 16–231 (the 6×6×6 cube). */
function cubeColor(i: number): string {
  const steps = [0, 95, 135, 175, 215, 255];
  const n = i - 16;
  const hex = (v: number) => v.toString(16).padStart(2, "0");
  return `#${hex(steps[Math.floor(n / 36)])}${hex(steps[Math.floor(n / 6) % 6])}${hex(steps[n % 6])}`;
}

/** Adds colours 16–99 to a theme, with 99 set to the accent and the rest left at xterm's defaults. */
export function withAccentSlot<T extends object>(theme: T, accent: string): T & { extendedAnsi: string[] } {
  const extendedAnsi: string[] = [];
  for (let i = 16; i < ACCENT_SLOT; i++) extendedAnsi.push(cubeColor(i));
  extendedAnsi.push(accent);
  return { ...theme, extendedAnsi };
}
