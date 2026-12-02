import { beforeEach, expect, test } from "vitest";
import {
  closePane,
  emptyWorkspace,
  focusTabIndex,
  markExited,
  mostRecentTabFor,
  moveFocus,
  openTab,
  renameTab,
  setCwd,
  setIdGenerator,
  split,
  type Pane,
  type Workspace,
} from "./workspace";

let n = 0;
beforeEach(() => {
  n = 0;
  setIdGenerator(() => `id${++n}`);
});

const chat = (cwd = "C:\\P\\chat-app"): Omit<Pane, "id"> => ({
  project: "chat-app",
  shell: "powerShell",
  cwd,
  projectPath: "C:\\P\\chat-app",
});

test("openTab adds an active tab with one pane", () => {
  const ws = openTab(emptyWorkspace(), chat(), 1);
  expect(ws.tabs).toHaveLength(1);
  expect(ws.activeTab).toBe(ws.tabs[0].id);
  expect(ws.tabs[0].layout).toEqual({ pane: ws.tabs[0].focusedPane });
});

test("split then close returns to single pane", () => {
  let ws = openTab(emptyWorkspace(), chat(), 1);
  const first = ws.tabs[0].focusedPane;
  ws = split(ws, "row", chat("C:\\P\\chat-app\\frontend"), 2);
  const second = ws.tabs[0].focusedPane;
  expect(second).not.toBe(first);
  expect(ws.tabs[0].layout).toEqual({ split: "row", children: [{ pane: first }, { pane: second }] });
  ws = closePane(ws, second);
  expect(ws.tabs[0].layout).toEqual({ pane: first });
  expect(ws.tabs[0].focusedPane).toBe(first);
  expect(ws.panes[second]).toBeUndefined();
});

test("closing last pane of tab removes tab and activates right neighbour", () => {
  let ws = openTab(emptyWorkspace(), chat(), 1);
  ws = openTab(ws, chat(), 2);
  ws = openTab(ws, chat(), 3);
  ws = focusTabIndex(ws, 2, 4);
  const [t1, t2, t3] = ws.tabs;
  ws = closePane(ws, t2.focusedPane);
  expect(ws.tabs.map((t) => t.id)).toEqual([t1.id, t3.id]);
  expect(ws.activeTab).toBe(t3.id);
  ws = closePane(ws, t3.focusedPane);
  expect(ws.activeTab).toBe(t1.id);
  ws = closePane(ws, t1.focusedPane);
  expect(ws.activeTab).toBeNull();
});

test("moveFocus follows the split direction", () => {
  let ws = openTab(emptyWorkspace(), chat(), 1);
  const left = ws.tabs[0].focusedPane;
  ws = split(ws, "row", chat(), 2);
  const right = ws.tabs[0].focusedPane;
  expect(moveFocus(ws, "left").tabs[0].focusedPane).toBe(left);
  expect(moveFocus(moveFocus(ws, "left"), "right").tabs[0].focusedPane).toBe(right);
  expect(moveFocus(ws, "up").tabs[0].focusedPane).toBe(right);
});

test("pane exit marks pane", () => {
  const ws = openTab(emptyWorkspace(), chat(), 1);
  const p = ws.tabs[0].focusedPane;
  expect(markExited(ws, p, 1).panes[p].exited).toBe(1);
});

test("setCwd and renameTab", () => {
  let ws = openTab(emptyWorkspace(), chat(), 1);
  const p = ws.tabs[0].focusedPane;
  ws = setCwd(ws, p, "C:\\P\\chat-app\\backend");
  expect(ws.panes[p].cwd).toBe("C:\\P\\chat-app\\backend");
  ws = renameTab(ws, ws.tabs[0].id, "api server");
  expect(ws.tabs[0].customName).toBe("api server");
  ws = renameTab(ws, ws.tabs[0].id, undefined);
  expect(ws.tabs[0].customName).toBeUndefined();
});

test("mostRecentTabFor picks the last focused tab of that project", () => {
  let ws: Workspace = openTab(emptyWorkspace(), chat(), 1);
  ws = openTab(ws, { ...chat(), project: "site", projectPath: "C:\\P\\site", cwd: "C:\\P\\site" }, 2);
  ws = openTab(ws, chat(), 3);
  ws = focusTabIndex(ws, 1, 10);
  expect(mostRecentTabFor(ws, "chat-app")?.id).toBe(ws.tabs[0].id);
  expect(mostRecentTabFor(ws, "nope")).toBeUndefined();
  expect(mostRecentTabFor(ws, null)).toBeUndefined();
});
