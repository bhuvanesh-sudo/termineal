// Tab names for the bottom bar.
import { panesOf, type Pane, type ShellKind, type Tab, type Workspace } from "./workspace";

const SHELL_SHORT: Record<ShellKind, string> = { powerShell: "PS", gitBash: "Bash", cmd: "CMD" };

export function shellShort(k: ShellKind): string {
  return SHELL_SHORT[k];
}

function norm(p: string): string {
  return p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

/** Last folder name below the project root, or "" at the root. */
export function folderOf(p: Pane): string {
  const cwd = norm(p.cwd);
  const root = norm(p.projectPath);
  if (cwd === root) return "";
  const parts = p.cwd.replace(/\\/g, "/").replace(/\/+$/, "").split("/");
  return parts[parts.length - 1] ?? "";
}

function projectName(p: Pane | undefined, compact: boolean): string {
  const name = p?.project ?? "Projects";
  return compact && name.length > 14 ? `${name.slice(0, 14)}…` : name;
}

export function tabLabel(ws: Workspace, tab: Tab, compact: boolean): string {
  if (tab.customName) return tab.customName;
  const panes = panesOf(tab.layout)
    .map((id) => ws.panes[id])
    .filter((p): p is Pane => !!p);
  const first = panes[0];
  const project = projectName(first, compact);
  if (panes.length > 1) {
    if (compact) return `${project} ▸ ${panes.length} panes`;
    return `${project} ▸ ${panes.map((p) => folderOf(p) || shellShort(p.shell)).join(" | ")}`;
  }
  if (!first) return project;
  const folder = folderOf(first);
  const shell = shellShort(first.shell);
  if (compact) return `${project} ▸ ${folder || shell}`;
  return folder ? `${project} ▸ ${folder} · ${shell}` : `${project} ▸ ${shell}`;
}
