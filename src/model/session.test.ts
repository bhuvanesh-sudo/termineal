import { beforeEach, expect, test } from "vitest";
import { emptyWorkspace, openTab, panesOf, renameTab, setCwd, setIdGenerator, setSplitRatio, split, type Layout, type Workspace } from "./workspace";
import { restoreSession, serializeSession, sessionPaths, type SessionData } from "./session";

let n = 0;
beforeEach(() => {
  n = 0;
  setIdGenerator(() => `id${++n}`);
});

const ROOT = "C:\\P";
const paths: Record<string, string> = { "chat-app": `${ROOT}\\chat-app`, portfolio: `${ROOT}\\portfolio` };
const ctx = (existing: (p: string) => boolean = () => true, projects = paths) => ({
  projectPath: (name: string | null) => (name === null ? ROOT : projects[name] ?? null),
  exists: existing,
  newId: () => `r${++n}`,
  now: 1000,
});

function pane(project: string | null, shell: "powerShell" | "gitBash" | "cmd" = "powerShell", sub = "") {
  const projectPath = project === null ? ROOT : paths[project];
  return { project, shell, cwd: projectPath + sub, projectPath };
}

/** Shape of a workspace without ids, for comparing round trips. */
function shapeOf(ws: Workspace) {
  return {
    active: ws.tabs.findIndex((t) => t.id === ws.activeTab),
    tabs: ws.tabs.map((t) => ({
      name: t.customName,
      focused: panesOf(t.layout).indexOf(t.focusedPane),
      layout: JSON.parse(
        JSON.stringify(t.layout, (k, v) => (k === "pane" && typeof v === "string" ? (({ project, shell, cwd }) => ({ project, shell, cwd }))(ws.panes[v]) : v)),
      ),
    })),
  };
}

function sample(): Workspace {
  let ws = openTab(emptyWorkspace(), pane("chat-app", "powerShell", "\\backend"), 1);
  ws = split(ws, "row", pane("chat-app", "powerShell", "\\frontend"), 2);
  ws = renameTab(ws, ws.tabs[0].id, "api");
  ws = openTab(ws, pane("portfolio", "gitBash"), 3);
  ws = openTab(ws, pane(null, "cmd"), 4);
  return { ...ws, activeTab: ws.tabs[1].id };
}

test("round trip", () => {
  const ws = sample();
  expect(shapeOf(restoreSession(serializeSession(ws), ctx()))).toEqual(shapeOf(ws));
});

test("deleted project panes dropped and split collapsed", () => {
  let ws = openTab(emptyWorkspace(), pane("chat-app", "powerShell", "\\backend"), 1);
  ws = split(ws, "row", pane("portfolio"), 2);
  const data = serializeSession(ws);
  const r = restoreSession(data, ctx(() => true, { "chat-app": paths["chat-app"] }));
  expect(r.tabs).toHaveLength(1);
  expect("pane" in r.tabs[0].layout).toBe(true);
  expect(r.panes[r.tabs[0].focusedPane].project).toBe("chat-app");
  expect(r.panes[r.tabs[0].focusedPane].cwd).toBe(`${ROOT}\\chat-app\\backend`);
});

test("tab with only deleted projects disappears", () => {
  const ws = sample();
  const r = restoreSession(serializeSession(ws), ctx(() => true, { "chat-app": paths["chat-app"] }));
  expect(r.tabs.map((t) => t.customName ?? r.panes[t.focusedPane].project)).toEqual(["api", null]);
  expect(r.activeTab).toBe(r.tabs[0].id);
});

test("missing cwd falls back to project root", () => {
  let ws = openTab(emptyWorkspace(), pane("chat-app", "powerShell", "\\gone"), 1);
  ws = setCwd(ws, ws.tabs[0].focusedPane, `${ROOT}\\chat-app\\gone`);
  const r = restoreSession(serializeSession(ws), ctx((p) => !p.endsWith("gone")));
  expect(r.panes[r.tabs[0].focusedPane].cwd).toBe(`${ROOT}\\chat-app`);
});

test("unknown version gives empty workspace", () => {
  expect(restoreSession({ version: 2 } as unknown as SessionData, ctx()).tabs).toEqual([]);
  expect(restoreSession(null as unknown as SessionData, ctx()).tabs).toEqual([]);
});

test("active index out of range falls back to first tab", () => {
  const data = serializeSession(sample());
  const r = restoreSession({ ...data, activeIndex: 9 }, ctx());
  expect(r.activeTab).toBe(r.tabs[0].id);
});

test("collectPaths lists every cwd so existence can be checked once", async () => {
  const { sessionPaths } = await import("./session");
  expect(sessionPaths(serializeSession(sample())).sort()).toEqual(
    [`${ROOT}\\chat-app\\backend`, `${ROOT}\\chat-app\\frontend`, `${ROOT}\\portfolio`, ROOT].sort(),
  );
});

test("malformed session data never throws", () => {
  const bad = [
    { version: 1, tabs: [{}], activeIndex: 0 },
    { version: 1, tabs: [{ layout: { split: "row", children: [] } }], activeIndex: 0 },
    { version: 1, tabs: [{ layout: { pane: { project: 5, shell: "zsh", cwd: null } } }], activeIndex: 0 },
    { version: 1, tabs: "nope", activeIndex: 0 },
  ] as unknown as SessionData[];
  for (const d of bad) {
    expect(() => sessionPaths(d)).not.toThrow();
    expect(() => restoreSession(d, ctx())).not.toThrow();
  }
  // A good tab next to a broken one survives.
  const good = serializeSession(sample()).tabs[2];
  const r = restoreSession({ version: 1, tabs: [{} as never, good], activeIndex: 1 }, ctx());
  expect(r.tabs).toHaveLength(1);
});

test("panes in the projects folder are dropped when that folder is gone", () => {
  const data = serializeSession(sample());
  const r = restoreSession(data, { ...ctx(), projectPath: (n: string | null) => (n === null ? null : paths[n] ?? null) });
  expect(Object.values(r.panes).some((p) => p.project === null)).toBe(false);
});

test("split sizes are saved and restored; bad sizes fall back to half", () => {
  let ws = sample();
  ws = setSplitRatio(ws, ws.tabs[0].id, [], 0.3);
  const data = serializeSession(ws);
  const back = restoreSession(data, ctx());
  expect((back.tabs[0].layout as Extract<Layout, { split: string }>).ratio).toBe(0.3);
  const bad = JSON.parse(JSON.stringify(data));
  bad.tabs[0].layout.ratio = "wide";
  expect((restoreSession(bad, ctx()).tabs[0].layout as Extract<Layout, { split: string }>).ratio).toBeUndefined();
  bad.tabs[0].layout.ratio = 7;
  expect((restoreSession(bad, ctx()).tabs[0].layout as Extract<Layout, { split: string }>).ratio).toBe(0.85);
});
