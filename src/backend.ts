// Typed wrappers around the Rust commands.
import { invoke } from "@tauri-apps/api/core";
import type { LineSpacing } from "./look/fonts";
import type { ShellKind } from "./model/workspace";

export type ProjectKind = "js" | "python" | "other";

export interface Project {
  name: string;
  path: string;
  kind: ProjectKind;
  color: string | null;
  lastOpened: number | null;
  pinned?: boolean;
  hidden?: boolean;
}

export type InputMode = "mouse" | "keys";

export interface Settings {
  projectsRoot: string | null;
  wallpaper: string | null;
  panelOpacity: number;
  wallpaperBlur: number;
  autoTheme: boolean;
  manualTheme: "dark" | "light";
  accentFromWallpaper: boolean;
  manualAccent: string;
  defaultShell: ShellKind;
  gitBashPath: string;
  powershell: "auto" | "pwsh" | "windows";
  restoreSession: boolean;
  venvAutoActivate: boolean;
  inputMode: InputMode;
  firstRunDone: boolean;
  terminalFont: string;
  fontSize: number;
  lineSpacing: LineSpacing;
  styledPrompt: boolean;
  /** e.g. "Ctrl+Backquote"; empty means no global hotkey. */
  globalHotkey: string;
}

export interface Shortcut {
  name: string;
  description: string;
  params: string[];
  confirm: boolean;
  steps: string[];
}

export const backend = {
  projectsList: () => invoke<Project[]>("projects_list"),
  projectsTouch: (name: string) => invoke<void>("projects_touch", { name }),
  projectColorSet: (name: string, color: string | null) => invoke<void>("project_color_set", { name, color }),
  projectPin: (name: string, on: boolean) => invoke<void>("project_pin", { name, on }),
  projectHide: (name: string, on: boolean) => invoke<void>("project_hide", { name, on }),
  settingsGet: () => invoke<{ value: Settings; warning: string | null }>("settings_get"),
  settingsSet: (value: Settings) => invoke<void>("settings_set", { value }),
  configRead: (name: string) => invoke<string | null>("config_read", { name }),
  configWriteIfMissing: (name: string, contents: string) => invoke<void>("config_write_if_missing", { name, contents }),
  openVsCode: (path: string) => invoke<void>("open_vscode", { path }),
  appWarnings: () => invoke<string[]>("app_warnings"),
  shortcutsList: () => invoke<Shortcut[]>("shortcuts_list"),
  wallpaperSet: (source: string) => invoke<string>("wallpaper_set", { source }),
  wallpaperRead: (path: string) => invoke<ArrayBuffer>("wallpaper_read", { path }),
  sessionGet: () => invoke<string | null>("session_get"),
  sessionSet: (json: string) => invoke<void>("session_set", { json }),
  pathExists: (paths: string[]) => invoke<boolean[]>("path_exists", { paths }),
};
