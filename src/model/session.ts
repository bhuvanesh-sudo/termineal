// Saving and restoring the open tabs between launches. Only where each
// terminal was (project, folder, shell) is saved; nothing is re-run.
import { MIN_RATIO, panesOf, type Layout, type Pane, type ShellKind, type Tab, type Workspace, emptyWorkspace } from "./workspace";

export interface PaneData {
  project: string | null;
  shell: ShellKind;
  cwd: string;
}

export type LayoutData = { pane: PaneData } | { split: "row" | "col"; ratio?: number; children: [LayoutData, LayoutData] };

export interface SessionData {
  version: 1;
  tabs: { customName?: string; layout: LayoutData; focusedIndex: number }[];
  activeIndex: number;
}

export interface RestoreContext {
  /** The project's folder, or null when it no longer exists. `null` name = the projects folder. */
  projectPath(name: string | null): string | null;
  exists(path: string): boolean;
  newId(): string;
  now: number;
}

function layoutToData(ws: Workspace, l: Layout): LayoutData {
  if ("pane" in l) {
    const p = ws.panes[l.pane];
    return { pane: { project: p.project, shell: p.shell, cwd: p.cwd } };
  }
  const children: [LayoutData, LayoutData] = [layoutToData(ws, l.children[0]), layoutToData(ws, l.children[1])];
  return l.ratio === undefined ? { split: l.split, children } : { split: l.split, ratio: l.ratio, children };
}

export function serializeSession(ws: Workspace): SessionData {
  return {
    version: 1,
    tabs: ws.tabs.map((t) => ({
      ...(t.customName ? { customName: t.customName } : {}),
      layout: layoutToData(ws, t.layout),
      focusedIndex: Math.max(0, panesOf(t.layout).indexOf(t.focusedPane)),
    })),
    activeIndex: Math.max(0, ws.tabs.findIndex((t) => t.id === ws.activeTab)),
  };
}

const SHELLS: readonly string[] = ["powerShell", "gitBash", "cmd"];

/** A hand-edited or damaged file can hold anything; these check the shape. */
function isPaneData(p: unknown): p is PaneData {
  const v = p as PaneData;
  return !!v && typeof v === "object" && (v.project === null || typeof v.project === "string") && SHELLS.includes(v.shell) && typeof v.cwd === "string";
}
function isLayoutData(l: unknown): l is LayoutData {
  if (!l || typeof l !== "object") return false;
  if ("pane" in l) return isPaneData((l as { pane: unknown }).pane);
  const s = l as { split?: unknown; children?: unknown };
  return (s.split === "row" || s.split === "col") && Array.isArray(s.children) && s.children.length === 2;
}

/** Every folder a session refers to, so their existence can be checked in one call. */
export function sessionPaths(data: SessionData): string[] {
  const out: string[] = [];
  const walk = (l: unknown): void => {
    if (!isLayoutData(l)) return;
    if ("pane" in l) out.push(l.pane.cwd);
    else l.children.forEach(walk);
  };
  if (data?.version === 1 && Array.isArray(data.tabs)) data.tabs.forEach((t) => walk(t?.layout));
  return out;
}

/** Rebuilds a layout, dropping panes whose project is gone; a split that lost a side collapses. */
function restoreLayout(l: LayoutData, ctx: RestoreContext, panes: Record<string, Pane>): Layout | null {
  if (!isLayoutData(l)) return null;
  if ("pane" in l) {
    const projectPath = ctx.projectPath(l.pane.project);
    if (projectPath === null) return null;
    const id = ctx.newId();
    const cwd = l.pane.cwd && ctx.exists(l.pane.cwd) ? l.pane.cwd : projectPath;
    panes[id] = { id, project: l.pane.project, shell: l.pane.shell, cwd, projectPath };
    return { pane: id };
  }
  const a = restoreLayout(l.children[0], ctx, panes);
  const b = restoreLayout(l.children[1], ctx, panes);
  if (a && b) {
    const r = l.ratio;
    if (typeof r !== "number" || !Number.isFinite(r)) return { split: l.split, children: [a, b] };
    return { split: l.split, ratio: Math.min(1 - MIN_RATIO, Math.max(MIN_RATIO, r)), children: [a, b] };
  }
  return a ?? b;
}

export function restoreSession(data: SessionData, ctx: RestoreContext): Workspace {
  if (!data || data.version !== 1 || !Array.isArray(data.tabs)) return emptyWorkspace();
  const panes: Record<string, Pane> = {};
  const tabs: Tab[] = [];
  let active: string | null = null;
  data.tabs.forEach((t, i) => {
    const layout = restoreLayout(t?.layout, ctx, panes);
    if (!layout) return;
    const ids = panesOf(layout);
    const tab: Tab = {
      id: ctx.newId(),
      layout,
      focusedPane: ids[Math.min(Math.max(0, Number(t.focusedIndex) || 0), ids.length - 1)],
      lastFocusedAt: ctx.now,
      ...(typeof t.customName === "string" && t.customName ? { customName: t.customName } : {}),
    };
    if (i === data.activeIndex) active = tab.id;
    tabs.push(tab);
  });
  return { tabs, panes, activeTab: active ?? tabs[0]?.id ?? null };
}
