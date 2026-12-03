// What the start screen and Ctrl+P list.
import type { Project, Shortcut } from "../backend";
import { fuzzyScore } from "./fuzzy";
import { mostRecentTabFor, type ShellKind, type Workspace } from "./workspace";

export type PaletteKind = "projects-root" | "project" | "new-terminal" | "shortcut" | "settings";

export interface PaletteItem {
  kind: PaletteKind;
  label: string;
  detail?: string;
  hotkey?: string;
  project?: Project | null;
  shell?: ShellKind;
  shortcut?: Shortcut;
}

export const SHELL_LABEL: Record<ShellKind, string> = {
  powerShell: "PowerShell",
  gitBash: "Git Bash",
  cmd: "Command Prompt",
};

/**
 * @param activeProject the active tab's project: a Project, null for the
 *   projects folder, or undefined when nothing is open.
 */
export function buildItems(
  query: string,
  projects: Project[],
  shortcuts: Shortcut[],
  _ws: Workspace,
  activeProject: Project | null | undefined,
): PaletteItem[] {
  const items: PaletteItem[] = [{ kind: "projects-root", label: "Projects folder", project: null }];
  const q = query.trim();
  // Hidden projects are only left out of the list; a search still finds them.
  const listed = q ? projects : projects.filter((p) => !p.hidden);
  listed.forEach((p, i) => items.push({ kind: "project", label: p.name, project: p, hotkey: i < 9 ? String(i + 1) : undefined }));
  if (activeProject !== undefined) {
    const where = activeProject?.name ?? "Projects";
    for (const shell of ["powerShell", "gitBash", "cmd"] as ShellKind[]) {
      items.push({ kind: "new-terminal", label: `New terminal: ${SHELL_LABEL[shell]} in ${where}`, project: activeProject, shell });
    }
  }
  if (!q) {
    items.push({ kind: "settings", label: "Settings" });
    return items;
  }
  for (const s of shortcuts) items.push({ kind: "shortcut", label: `${s.name}: ${s.description}`, shortcut: s });
  items.push({ kind: "settings", label: "Settings" });

  return items
    .map((item, i) => ({ item, i, score: fuzzyScore(q, item.kind === "shortcut" ? item.shortcut!.name : item.label) }))
    .filter((x) => x.score !== null)
    .sort((a, b) => b.score! - a.score! || a.i - b.i)
    .map(({ item }) => ({ ...item, hotkey: undefined }));
}

export type EnterAction = { kind: "focus"; tabId: string } | { kind: "open"; forceNew: boolean };

/** Enter jumps to the project's most recent tab; Shift+Enter always opens a new one. */
export function enterAction(ws: Workspace, item: PaletteItem, shift: boolean): EnterAction {
  if (!shift && item.kind === "project" && item.project) {
    const t = mostRecentTabFor(ws, item.project.name);
    if (t) return { kind: "focus", tabId: t.id };
  }
  return { kind: "open", forceNew: shift };
}

/** "2 min ago", "yesterday", … for a last-opened time. */
export function relativeTime(ms: number | null, now: number): string {
  if (ms === null) return "";
  const s = Math.max(0, (now - ms) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  if (d < 14) return "last week";
  return `${Math.floor(d / 7)} weeks ago`;
}
