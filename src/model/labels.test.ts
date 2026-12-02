import { beforeEach, expect, test } from "vitest";
import { emptyWorkspace, openTab, renameTab, setIdGenerator, split, type Pane } from "./workspace";
import { tabLabel } from "./labels";

let n = 0;
beforeEach(() => {
  n = 0;
  setIdGenerator(() => `id${++n}`);
});

const pane = (cwd: string, project: string | null = "chat-app", projectPath = "C:\\P\\chat-app"): Omit<Pane, "id"> => ({
  project,
  shell: "powerShell",
  cwd,
  projectPath,
});

test("labels", () => {
  const wsRoot = openTab(emptyWorkspace(), pane("C:\\P\\chat-app"), 1);
  expect(tabLabel(wsRoot, wsRoot.tabs[0], false)).toBe("chat-app ▸ PS");
  const wsBackend = openTab(emptyWorkspace(), pane("C:\\P\\chat-app\\backend"), 1);
  expect(tabLabel(wsBackend, wsBackend.tabs[0], false)).toBe("chat-app ▸ backend · PS");
  expect(tabLabel(wsBackend, wsBackend.tabs[0], true)).toBe("chat-app ▸ backend");
  const wsSplit = split(wsBackend, "row", pane("C:\\P\\chat-app\\frontend"), 2);
  expect(tabLabel(wsSplit, wsSplit.tabs[0], false)).toBe("chat-app ▸ backend | frontend");
  expect(tabLabel(wsSplit, wsSplit.tabs[0], true)).toBe("chat-app ▸ 2 panes");
  const wsProjectsFolder = openTab(emptyWorkspace(), pane("C:\\P", null, "C:\\P"), 1);
  expect(tabLabel(wsProjectsFolder, wsProjectsFolder.tabs[0], false)).toBe("Projects ▸ PS");
  const renamed = renameTab(wsSplit, wsSplit.tabs[0].id, "api server");
  expect(tabLabel(renamed, renamed.tabs[0], true)).toBe("api server");
});

test("shell names and long project names", () => {
  const bash = openTab(emptyWorkspace(), { ...pane("C:\\P\\chat-app"), shell: "gitBash" }, 1);
  expect(tabLabel(bash, bash.tabs[0], false)).toBe("chat-app ▸ Bash");
  const long = openTab(emptyWorkspace(), pane("C:\\P\\a-really-long-project-name", "a-really-long-project-name", "C:\\P\\a-really-long-project-name"), 1);
  expect(tabLabel(long, long.tabs[0], true)).toBe("a-really-long-… ▸ PS");
  expect(tabLabel(long, long.tabs[0], false)).toBe("a-really-long-project-name ▸ PS");
});

test("cwd case and trailing separators don't create a folder name", () => {
  const ws = openTab(emptyWorkspace(), pane("c:\\p\\Chat-App\\"), 1);
  expect(tabLabel(ws, ws.tabs[0], false)).toBe("chat-app ▸ PS");
});
