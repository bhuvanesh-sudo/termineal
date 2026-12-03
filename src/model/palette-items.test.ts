import { beforeEach, expect, test } from "vitest";
import type { Project, Shortcut } from "../backend";
import { buildItems, enterAction } from "./palette-items";
import { emptyWorkspace, openTab, setIdGenerator } from "./workspace";

let n = 0;
beforeEach(() => {
  n = 0;
  setIdGenerator(() => `t${++n}`);
});

const proj = (name: string, lastOpened: number | null = null): Project => ({
  name,
  path: `C:\\P\\${name}`,
  kind: "js",
  color: null,
  lastOpened,
});
const projects = [proj("chat-app", 2), proj("portfolio-site", 1)];
const defaults: Shortcut[] = [
  { name: "killport", description: "End whatever is listening on a port", params: ["port"], confirm: false, steps: ["ptx killport {port}"] },
  { name: "save", description: "Add all, commit with a message, push", params: ["msg"], confirm: true, steps: ["git add -A"] },
];

test("empty query order and hotkeys", () => {
  const items = buildItems("", projects, [], emptyWorkspace(), undefined);
  expect(items[0]).toMatchObject({ kind: "projects-root", label: "Projects folder" });
  expect(items[1]).toMatchObject({ kind: "project", hotkey: "1", label: "chat-app" });
  expect(items[2]).toMatchObject({ kind: "project", hotkey: "2", label: "portfolio-site" });
  expect(items[items.length - 1]).toMatchObject({ kind: "settings", label: "Settings" });
  expect(items.some((i) => i.kind === "new-terminal")).toBe(false);
});

test("new-terminal items for the active project", () => {
  const items = buildItems("", projects, [], emptyWorkspace(), projects[0]);
  const labels = items.filter((i) => i.kind === "new-terminal").map((i) => i.label);
  expect(labels).toEqual(["New terminal: PowerShell in chat-app", "New terminal: Git Bash in chat-app", "New terminal: Command Prompt in chat-app"]);
});

test("only nine hotkeys", () => {
  const many = Array.from({ length: 12 }, (_, i) => proj(`p${i}`));
  const hot = buildItems("", many, [], emptyWorkspace(), undefined).filter((i) => i.hotkey);
  expect(hot.map((i) => i.hotkey)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
});

test("enter focuses existing tab unless shift", () => {
  const ws = openTab(emptyWorkspace(), { project: "chat-app", projectPath: "C:\\P\\chat-app", cwd: "C:\\P\\chat-app", shell: "powerShell" }, 1);
  const chatItem = buildItems("", projects, [], ws, undefined)[1];
  expect(enterAction(ws, chatItem, false)).toEqual({ kind: "focus", tabId: ws.tabs[0].id });
  expect(enterAction(ws, chatItem, true)).toEqual({ kind: "open", forceNew: true });
  const portfolio = buildItems("", projects, [], ws, undefined)[2];
  expect(enterAction(ws, portfolio, false)).toEqual({ kind: "open", forceNew: false });
});

test("shortcuts searchable", () => {
  const items = buildItems("killp", projects, defaults, emptyWorkspace(), undefined);
  expect(items[0]).toMatchObject({ kind: "shortcut", label: "killport: End whatever is listening on a port" });
  expect(buildItems("zzzz", projects, defaults, emptyWorkspace(), undefined)).toEqual([]);
});

test("hidden projects stay out of the list but can still be searched", () => {
  const ps = [
    { name: "leg-rag", path: "C:\\P\\leg-rag", kind: "python" as const, color: null, lastOpened: 2, pinned: true, hidden: false },
    { name: "old-site", path: "C:\\P\\old-site", kind: "js" as const, color: null, lastOpened: 1, pinned: false, hidden: true },
    { name: "portfolio", path: "C:\\P\\portfolio", kind: "js" as const, color: null, lastOpened: null, pinned: false, hidden: false },
  ];
  const list = buildItems("", ps, [], emptyWorkspace(), undefined).filter((i) => i.kind === "project");
  expect(list.map((i) => i.label)).toEqual(["leg-rag", "portfolio"]);
  expect(list.map((i) => i.hotkey)).toEqual(["1", "2"]);
  const found = buildItems("old", ps, [], emptyWorkspace(), undefined).filter((i) => i.kind === "project");
  expect(found.map((i) => i.label)).toEqual(["old-site"]);
});
