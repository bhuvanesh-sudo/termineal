import { beforeEach, describe, expect, test } from "vitest";
import {
  closePane,
  emptyWorkspace,
  evenSplits,
  focusTab,
  focusTabIndex,
  noteOutput,
  notePrompt,
  setSplitRatio,
  type Layout,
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

const P = (project: string): Omit<Pane, "id"> => ({ ...chat(), project });

describe("resizable splits", () => {
  const ratioOf = (l: Layout) => ("split" in l ? (l.ratio ?? 0.5) : undefined);

  test("a split's size can be set, within limits", () => {
    let ws = openTab(emptyWorkspace(), P("a"), 1);
    ws = split(ws, "row", P("b"), 2);
    const t = ws.tabs[0];
    expect(ratioOf(setSplitRatio(ws, t.id, [], 0.7).tabs[0].layout)).toBe(0.7);
    expect(ratioOf(setSplitRatio(ws, t.id, [], 0.99).tabs[0].layout)).toBe(0.85);
    expect(ratioOf(setSplitRatio(ws, t.id, [], 0.01).tabs[0].layout)).toBe(0.15);
  });

  test("sizes survive splitting another pane and closing one", () => {
    let ws = openTab(emptyWorkspace(), P("a"), 1);
    ws = split(ws, "row", P("b"), 2); // [a | b], b focused
    ws = setSplitRatio(ws, ws.tabs[0].id, [], 0.3);
    ws = split(ws, "col", P("c"), 3); // [a | [b / c]]
    const outer = ws.tabs[0].layout;
    expect(ratioOf(outer)).toBe(0.3);
    ws = setSplitRatio(ws, ws.tabs[0].id, [1], 0.6);
    const c = ws.tabs[0].focusedPane;
    ws = closePane(ws, c); // [a | b]
    expect(ratioOf(ws.tabs[0].layout)).toBe(0.3);
  });

  test("evening out resets every split in the tab", () => {
    let ws = openTab(emptyWorkspace(), P("a"), 1);
    ws = split(ws, "row", P("b"), 2);
    ws = split(ws, "col", P("c"), 3);
    ws = setSplitRatio(ws, ws.tabs[0].id, [], 0.3);
    ws = setSplitRatio(ws, ws.tabs[0].id, [1], 0.8);
    const even = evenSplits(ws, ws.tabs[0].id).tabs[0].layout;
    expect(ratioOf(even)).toBe(0.5);
    expect("split" in even && ratioOf(even.children[1])).toBe(0.5);
  });
});

describe("activity dots on background tabs", () => {
  function twoTabs() {
    let ws = openTab(emptyWorkspace(), P("a"), 1);
    const bgPane = ws.tabs[0].focusedPane;
    ws = openTab(ws, P("b"), 2); // second tab is active
    return { ws, bgPane, bgTab: ws.tabs[0].id };
  }

  test("output in a background tab marks it; the active tab never is", () => {
    const { ws, bgPane } = twoTabs();
    const w = noteOutput(ws, bgPane);
    expect(w.tabs[0].activity).toBe("output");
    expect(noteOutput(w, w.tabs[1].focusedPane).tabs[1].activity).toBeUndefined();
  });

  test("a prompt after output means its command finished", () => {
    const { ws, bgPane } = twoTabs();
    expect(notePrompt(ws, bgPane).tabs[0].activity).toBeUndefined(); // no output yet
    const w = notePrompt(noteOutput(ws, bgPane), bgPane);
    expect(w.tabs[0].activity).toBe("done");
    expect(noteOutput(w, bgPane).tabs[0].activity).toBe("output"); // new output after that
  });

  test("a background shell exiting counts as finished; visiting the tab clears it", () => {
    const { ws, bgPane, bgTab } = twoTabs();
    const w = markExited(noteOutput(ws, bgPane), bgPane, 0);
    expect(w.tabs[0].activity).toBe("done");
    expect(focusTab(w, bgTab, 5).tabs[0].activity).toBeUndefined();
  });
});
