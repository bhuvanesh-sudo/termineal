// Tabs, panes and splits: pure functions over an immutable Workspace.

export type ShellKind = "powerShell" | "gitBash" | "cmd";

export interface Pane {
  id: string;
  /** Project folder name; null means the projects folder itself. */
  project: string | null;
  shell: ShellKind;
  cwd: string;
  projectPath: string;
  /** Exit code once the shell has exited. */
  exited?: number;
}

/** ratio: share of the first child (0.15–0.85); missing means half. */
export type Layout = { pane: string } | { split: "row" | "col"; ratio?: number; children: [Layout, Layout] };

export interface Tab {
  id: string;
  layout: Layout;
  focusedPane: string;
  customName?: string;
  lastFocusedAt: number;
  /** Background tab: new output, or a command that has since finished. */
  activity?: "output" | "done";
}

export interface Workspace {
  tabs: Tab[];
  panes: Record<string, Pane>;
  activeTab: string | null;
}

let idGen: () => string = () => crypto.randomUUID();
export function setIdGenerator(fn: () => string): void {
  idGen = fn;
}
export function newId(): string {
  return idGen();
}

export function emptyWorkspace(): Workspace {
  return { tabs: [], panes: {}, activeTab: null };
}

export function activeTab(ws: Workspace): Tab | undefined {
  return ws.tabs.find((t) => t.id === ws.activeTab);
}

export function panesOf(layout: Layout): string[] {
  return "pane" in layout ? [layout.pane] : [...panesOf(layout.children[0]), ...panesOf(layout.children[1])];
}

function updateTab(ws: Workspace, tabId: string, f: (t: Tab) => Tab): Workspace {
  return { ...ws, tabs: ws.tabs.map((t) => (t.id === tabId ? f(t) : t)) };
}

function updatePane(ws: Workspace, paneId: string, f: (p: Pane) => Pane): Workspace {
  const p = ws.panes[paneId];
  return p ? { ...ws, panes: { ...ws.panes, [paneId]: f(p) } } : ws;
}

export function openTab(ws: Workspace, pane: Omit<Pane, "id">, now: number): Workspace {
  const paneId = newId();
  const tab: Tab = { id: newId(), layout: { pane: paneId }, focusedPane: paneId, lastFocusedAt: now };
  return { tabs: [...ws.tabs, tab], panes: { ...ws.panes, [paneId]: { ...pane, id: paneId } }, activeTab: tab.id };
}

function replaceLeaf(layout: Layout, paneId: string, with_: Layout): Layout {
  if ("pane" in layout) return layout.pane === paneId ? with_ : layout;
  return { ...layout, children: [replaceLeaf(layout.children[0], paneId, with_), replaceLeaf(layout.children[1], paneId, with_)] };
}

/** Splits the active tab's focused pane; the new pane gets focus. */
export function split(ws: Workspace, dir: "row" | "col", pane: Omit<Pane, "id">, now: number): Workspace {
  const tab = activeTab(ws);
  if (!tab) return openTab(ws, pane, now);
  const paneId = newId();
  const layout = replaceLeaf(tab.layout, tab.focusedPane, { split: dir, children: [{ pane: tab.focusedPane }, { pane: paneId }] });
  const next = updateTab(ws, tab.id, (t) => ({ ...t, layout, focusedPane: paneId, lastFocusedAt: now }));
  return { ...next, panes: { ...next.panes, [paneId]: { ...pane, id: paneId } } };
}

function removeLeaf(layout: Layout, paneId: string): Layout | null {
  if ("pane" in layout) return layout.pane === paneId ? null : layout;
  const [a, b] = layout.children.map((c) => removeLeaf(c, paneId));
  if (!a) return b;
  if (!b) return a;
  return { ...layout, children: [a, b] };
}

export function closePane(ws: Workspace, paneId: string): Workspace {
  const index = ws.tabs.findIndex((t) => panesOf(t.layout).includes(paneId));
  if (index < 0) return ws;
  const panes = { ...ws.panes };
  delete panes[paneId];
  const tab = ws.tabs[index];
  const layout = removeLeaf(tab.layout, paneId);
  if (layout) {
    const focusedPane = tab.focusedPane === paneId ? panesOf(layout)[0] : tab.focusedPane;
    return { ...ws, panes, tabs: ws.tabs.map((t, i) => (i === index ? { ...t, layout, focusedPane } : t)) };
  }
  const tabs = ws.tabs.filter((_, i) => i !== index);
  let active = ws.activeTab;
  if (active === tab.id) active = (tabs[index] ?? tabs[index - 1])?.id ?? null;
  return { tabs, panes, activeTab: active };
}

/** 1-based, like Ctrl+1..9. */
export function focusTabIndex(ws: Workspace, i: number, now: number = Date.now()): Workspace {
  const tab = ws.tabs[i - 1];
  if (!tab) return ws;
  return { ...updateTab(ws, tab.id, (t) => withoutActivity({ ...t, lastFocusedAt: now })), activeTab: tab.id };
}

export function focusTab(ws: Workspace, tabId: string, now: number = Date.now()): Workspace {
  const i = ws.tabs.findIndex((t) => t.id === tabId);
  return i < 0 ? ws : focusTabIndex(ws, i + 1, now);
}

export function focusPane(ws: Workspace, paneId: string): Workspace {
  const tab = ws.tabs.find((t) => panesOf(t.layout).includes(paneId));
  return tab ? { ...updateTab(ws, tab.id, (t) => ({ ...t, focusedPane: paneId })), activeTab: tab.id } : ws;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function rects(layout: Layout, r: Rect, out: Record<string, Rect>): Record<string, Rect> {
  if ("pane" in layout) {
    out[layout.pane] = r;
    return out;
  }
  const [a, b] = layout.children;
  const k = layout.ratio ?? 0.5;
  if (layout.split === "row") {
    rects(a, { ...r, w: r.w * k }, out);
    rects(b, { ...r, x: r.x + r.w * k, w: r.w * (1 - k) }, out);
  } else {
    rects(a, { ...r, h: r.h * k }, out);
    rects(b, { ...r, y: r.y + r.h * k, h: r.h * (1 - k) }, out);
  }
  return out;
}

export function moveFocus(ws: Workspace, dir: "left" | "right" | "up" | "down"): Workspace {
  const tab = activeTab(ws);
  if (!tab) return ws;
  const all = rects(tab.layout, { x: 0, y: 0, w: 1, h: 1 }, {});
  const cur = all[tab.focusedPane];
  if (!cur) return ws;
  const cx = cur.x + cur.w / 2;
  const cy = cur.y + cur.h / 2;
  const eps = 1e-9;
  let best: string | undefined;
  let bestDist = Infinity;
  for (const [id, r] of Object.entries(all)) {
    if (id === tab.focusedPane) continue;
    const ok =
      (dir === "left" && r.x + r.w <= cur.x + eps) ||
      (dir === "right" && r.x >= cur.x + cur.w - eps) ||
      (dir === "up" && r.y + r.h <= cur.y + eps) ||
      (dir === "down" && r.y >= cur.y + cur.h - eps);
    if (!ok) continue;
    const d = Math.hypot(r.x + r.w / 2 - cx, r.y + r.h / 2 - cy);
    if (d < bestDist) {
      bestDist = d;
      best = id;
    }
  }
  return best ? updateTab(ws, tab.id, (t) => ({ ...t, focusedPane: best! })) : ws;
}

export function setCwd(ws: Workspace, paneId: string, cwd: string): Workspace {
  return updatePane(ws, paneId, (p) => ({ ...p, cwd }));
}

export function markExited(ws: Workspace, paneId: string, code: number): Workspace {
  return setActivity(updatePane(ws, paneId, (p) => ({ ...p, exited: code })), paneId, () => "done");
}

export const MIN_RATIO = 0.15;

/** path: child indexes from the tab's root split down to the split to change. */
export function setSplitRatio(ws: Workspace, tabId: string, path: number[], ratio: number): Workspace {
  const r = Math.min(1 - MIN_RATIO, Math.max(MIN_RATIO, ratio));
  const at = (l: Layout, rest: number[]): Layout => {
    if ("pane" in l) return l;
    if (rest.length === 0) return { ...l, ratio: r };
    const [i, ...more] = rest;
    const children: [Layout, Layout] = [...l.children];
    children[i] = at(children[i], more);
    return { ...l, children };
  };
  return updateTab(ws, tabId, (t) => ({ ...t, layout: at(t.layout, path) }));
}

export function evenSplits(ws: Workspace, tabId: string): Workspace {
  const even = (l: Layout): Layout => {
    if ("pane" in l) return l;
    const { ratio: _r, ...rest } = l;
    return { ...rest, children: [even(l.children[0]), even(l.children[1])] };
  };
  return updateTab(ws, tabId, (t) => ({ ...t, layout: even(t.layout) }));
}

function withoutActivity(t: Tab): Tab {
  const { activity: _a, ...rest } = t;
  return rest;
}

function setActivity(ws: Workspace, paneId: string, next: (cur: Tab["activity"]) => Tab["activity"]): Workspace {
  const tab = ws.tabs.find((t) => panesOf(t.layout).includes(paneId));
  if (!tab || tab.id === ws.activeTab) return ws;
  const a = next(tab.activity);
  if (a === tab.activity) return ws;
  return updateTab(ws, tab.id, (t) => (a ? { ...t, activity: a } : withoutActivity(t)));
}

/** A pane printed something. */
export function noteOutput(ws: Workspace, paneId: string): Workspace {
  return setActivity(ws, paneId, () => "output");
}

/** A pane's shell showed its prompt again: whatever was running has finished. */
export function notePrompt(ws: Workspace, paneId: string): Workspace {
  return setActivity(ws, paneId, (cur) => (cur === "output" ? "done" : cur));
}

export function clearExited(ws: Workspace, paneId: string): Workspace {
  return updatePane(ws, paneId, (p) => {
    const { exited: _gone, ...rest } = p;
    return rest;
  });
}

export function renameTab(ws: Workspace, tabId: string, name: string | undefined): Workspace {
  const clean = name?.trim() || undefined;
  return updateTab(ws, tabId, (t) => {
    const { customName: _old, ...rest } = t;
    return clean ? { ...rest, customName: clean } : rest;
  });
}

export function mostRecentTabFor(ws: Workspace, project: string | null): Tab | undefined {
  if (project === null) return undefined;
  return ws.tabs
    .filter((t) => panesOf(t.layout).some((p) => ws.panes[p]?.project === project))
    .sort((a, b) => b.lastFocusedAt - a.lastFocusedAt)[0];
}
