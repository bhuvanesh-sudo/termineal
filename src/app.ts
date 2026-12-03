// The app controller: owns the workspace, the terminals and the screen.
import { listen } from "@tauri-apps/api/event";
import { homeDir } from "@tauri-apps/api/path";
import { backend, type InputMode, type Project, type Settings } from "./backend";
import { isCompact } from "./model/compact";
import {
  activeTab,
  clearExited,
  closePane,
  emptyWorkspace,
  focusPane,
  focusTab,
  focusTabIndex,
  markExited,
  noteOutput,
  notePrompt,
  setSplitRatio,
  evenSplits,
  mostRecentTabFor,
  moveFocus,
  openTab,
  panesOf,
  renameTab,
  setCwd,
  split,
  type Pane,
  type ShellKind,
  type Workspace,
} from "./model/workspace";
import { folderOf } from "./model/labels";
import { spawnPtyWith, type PtyHandle } from "./term/pty-client";
import { createTerminalView, type TerminalView } from "./term/terminal-view";
import { renderBottomBar } from "./ui/bottom-bar";
import { terminalFont, zoomedSize } from "./look/fonts";
import { closeMenu } from "./ui/menu";
import { renderPaneLayout } from "./ui/pane-layout";
import { SHELL_NAMES, showShellMenu } from "./ui/shell-menu";
import { toast } from "./ui/toast";

interface PaneRec {
  el: HTMLElement;
  header: HTMLElement;
  body: HTMLElement;
  notice: HTMLElement;
  view: TerminalView;
  pty: PtyHandle | null;
  resize: ResizeObserver;
}

export interface App {
  ws(): Workspace;
  settings(): Settings;
  projects(): Project[];
  /** Why the projects list is empty: no folder chosen, or the folder is missing. */
  projectsProblem(): "none-chosen" | string | null;
  openProject(project: Project | null, shell?: ShellKind, opts?: { forceNew?: boolean }): Promise<void>;
  split(dir: "row" | "col"): Promise<void>;
  closeFocusedPane(): void;
  focusTab(i: number): void;
  focusTabId(id: string): void;
  moveFocus(d: "left" | "right" | "up" | "down"): void;
  setMode(m: InputMode): void;
  startRename(): void;
  newTerminalMenu(anchor?: HTMLElement): Promise<void>;
  openVsCodeForActive(): void;
  focusedView(): TerminalView | undefined;
  focusedPane(): Pane | undefined;
  updateSettings(s: Settings): Promise<void>;
  reloadProjects(): Promise<void>;
  render(): void;
  /** Ctrl+=/-/0 and Ctrl+wheel: changes the terminal font size (saved). */
  zoom(dir: "in" | "out" | "reset"): void;
  /** Ctrl+Alt+=: every split in the tab back to half and half. */
  evenSplits(): void;
  /** The pane's box (for overlays such as the find bar). */
  paneEl(id: string): HTMLElement | undefined;
  /** Types text into a pane, as if pasted. */
  writeToPane(id: string, text: string): void;
  /** Hooks other modules plug into. */
  hooks: {
    showFind?: () => void;
    showStart?: () => void;
    showPalette?: () => void;
    onProjectsChanged?: () => void;
    showSettings?: () => void;
    onViewCreated?: (v: TerminalView) => void;
    onWorkspaceChanged?: (ws: Workspace) => void;
    onKey?: (e: KeyboardEvent, from: "terminal" | "window") => boolean;
  };
  allViews(): TerminalView[];
  replaceWorkspace(ws: Workspace): Promise<void>;
}

export async function createApp(root: HTMLElement): Promise<App> {
  let ws = emptyWorkspace();
  let settings = (await backend.settingsGet()).value;
  let projects: Project[] = [];
  let projectsProblem: string | null = null;
  let renaming: string | null = null;
  const recs = new Map<string, PaneRec>();
  const home = await homeDir();

  root.innerHTML = `<div class="wallpaper"></div><div class="stage"></div><div class="parking" hidden></div><div class="bottom-bar"></div>`;
  const stage = root.querySelector<HTMLElement>(".stage")!;
  const parking = root.querySelector<HTMLElement>(".parking")!;
  const bar = root.querySelector<HTMLElement>(".bottom-bar")!;

  const colorOf = (project: string | null) => (project ? projects.find((p) => p.name === project)?.color ?? null : null);
  const compact = () => isCompact(window.innerWidth);

  function setWs(next: Workspace) {
    ws = next;
    app.hooks.onWorkspaceChanged?.(ws);
    render();
  }

  /** Background-tab dots. Only re-renders when a tab's dot changes. */
  // Start-up output (before a shell's first prompt) and the prompt's own
  // text arriving just after it don't count as activity.
  const lastPrompt = new Map<string, number>();
  function noteActivity(paneId: string, what: "output" | "prompt") {
    const now = performance.now();
    const seen = lastPrompt.get(paneId);
    if (what === "prompt") lastPrompt.set(paneId, now);
    if (seen === undefined || (what === "output" && now - seen < 400)) return;
    const next = what === "output" ? noteOutput(ws, paneId) : notePrompt(ws, paneId);
    if (next !== ws) setWs(next);
  }

  function focusedPane(): Pane | undefined {
    const t = activeTab(ws);
    return t ? ws.panes[t.focusedPane] : undefined;
  }

  function projectFor(p: Pane | undefined): Project | null | undefined {
    if (!p) return undefined;
    if (p.project === null) return null;
    return projects.find((x) => x.name === p.project);
  }

  function writeNotice(rec: PaneRec, text: string | null) {
    rec.notice.hidden = text === null;
    rec.notice.textContent = text ?? "";
  }

  function createRec(pane: Pane): PaneRec {
    const el = document.createElement("div");
    el.className = "pane";
    el.dataset.pane = pane.id;
    el.innerHTML = `<div class="pane-header"></div><div class="pane-body"></div><div class="pane-notice" hidden></div>`;
    const header = el.querySelector<HTMLElement>(".pane-header")!;
    const body = el.querySelector<HTMLElement>(".pane-body")!;
    const notice = el.querySelector<HTMLElement>(".pane-notice")!;
    parking.appendChild(el);
    const view = createTerminalView(body);
    view.setFont(terminalFont(settings, compact()));
    view.onZoom((d) => app.zoom(d));
    app.hooks.onViewCreated?.(view);

    const rec: PaneRec = { el, header, body, notice, view, pty: null, resize: new ResizeObserver(() => fitPane(pane.id)) };
    rec.resize.observe(body);

    el.addEventListener("mousedown", () => {
      if (ws.panes[pane.id] && activeTab(ws)?.focusedPane !== pane.id) setWs(focusPane(ws, pane.id));
    });
    view.onInput((s) => {
      const p = ws.panes[pane.id];
      if (p?.exited !== undefined) {
        if (s === "\r") void respawn(pane.id);
        return;
      }
      void rec.pty?.write(s);
    });
    view.onCwd((cwd) => {
      // The shells report their folder with every prompt.
      noteActivity(pane.id, "prompt");
      if (ws.panes[pane.id]?.cwd !== cwd) setWs(setCwd(ws, pane.id, cwd));
    });
    view.onAppCommand(async (c) => {
      if (c.cmd === "open-tab") {
        await reloadProjects();
        const proj = projects.find((p) => sameFolder(p.path, c.arg));
        if (proj) await openProject(proj, undefined, { forceNew: true });
        else await openPaneIn({ project: null, projectPath: c.arg, cwd: c.arg, shell: settings.defaultShell });
      }
    });
    recs.set(pane.id, rec);
    return rec;
  }

  function fitPane(id: string) {
    const rec = recs.get(id);
    if (!rec || !rec.el.isConnected || rec.el.parentElement === parking) return;
    const { cols, rows } = rec.view.fit();
    void rec.pty?.resize(cols, rows);
  }

  async function start(pane: Pane) {
    const rec = recs.get(pane.id) ?? createRec(pane);
    writeNotice(rec, null);
    render();
    const { cols, rows } = rec.view.fit();
    try {
      rec.pty = await spawnPtyWith(
        { shell: pane.shell },
        {
          id: pane.id,
          cwd: pane.cwd,
          cols: Math.max(cols, 20),
          rows: Math.max(rows, 5),
          onData: (b) => {
            rec.view.write(b);
            noteActivity(pane.id, "output");
          },
          onHandle: (h) => (rec.pty = h),
        },
      );
      rec.pty.onExit((code) => {
        rec.pty = null;
        if (!ws.panes[pane.id]) return;
        writeNotice(rec, `[process exited with code ${code}]  Enter: restart · Ctrl+Shift+W: close`);
        setWs(markExited(ws, pane.id, code));
      });
    } catch (e) {
      rec.pty = null;
      writeNotice(rec, `${e}\nEnter: try again · Ctrl+Shift+W: close`);
      setWs(markExited(ws, pane.id, -1));
    }
  }

  async function respawn(id: string) {
    lastPrompt.delete(id);
    const p = ws.panes[id];
    if (!p) return;
    const rec = recs.get(id);
    rec?.view.write("\r\n");
    ws = clearExited(ws, id);
    await start(ws.panes[id]);
  }

  async function openPaneIn(pane: Omit<Pane, "id">, opts: { split?: "row" | "col" } = {}) {
    const next = opts.split ? split(ws, opts.split, pane, Date.now()) : openTab(ws, pane, Date.now());
    const t = activeTab(next)!;
    ws = next;
    await start(ws.panes[t.focusedPane]);
    setWs(ws);
    focusActive();
  }

  async function openProject(project: Project | null, shell?: ShellKind, opts: { forceNew?: boolean } = {}) {
    closeMenu();
    if (project && !opts.forceNew && !shell) {
      const existing = mostRecentTabFor(ws, project.name);
      if (existing) {
        setWs(focusTab(ws, existing.id));
        focusActive();
        return;
      }
    }
    const path = project?.path ?? settings.projectsRoot ?? home;
    if (project) void backend.projectsTouch(project.name).then(reloadProjects);
    await openPaneIn({ project: project?.name ?? null, projectPath: path, cwd: path, shell: shell ?? settings.defaultShell });
  }

  async function splitFocused(dir: "row" | "col") {
    const p = focusedPane();
    if (!p) return;
    await openPaneIn({ project: p.project, projectPath: p.projectPath, cwd: p.cwd, shell: p.shell }, { split: dir });
  }

  function disposePane(id: string) {
    const rec = recs.get(id);
    if (rec) {
      void rec.pty?.kill();
      rec.resize.disconnect();
      rec.view.dispose();
      rec.el.remove();
      recs.delete(id);
    }
  }

  function closeFocusedPane() {
    const t = activeTab(ws);
    if (!t) return;
    const id = t.focusedPane;
    disposePane(id);
    setWs(closePane(ws, id));
    if (ws.tabs.length === 0) app.hooks.showStart?.();
    else focusActive();
  }

  function closeTab(tabId: string) {
    const t = ws.tabs.find((x) => x.id === tabId);
    if (!t) return;
    let next = ws;
    for (const id of panesOf(t.layout)) {
      disposePane(id);
      next = closePane(next, id);
    }
    setWs(next);
    if (ws.tabs.length === 0) app.hooks.showStart?.();
    else focusActive();
  }

  function focusActive() {
    requestAnimationFrame(() => {
      const t = activeTab(ws);
      if (t) recs.get(t.focusedPane)?.view.focus();
    });
  }

  async function newTerminalMenu(anchor?: HTMLElement) {
    const shortcuts = await backend.shortcutsList().catch(() => []);
    const p = focusedPane();
    const proj = projectFor(p);
    const a = anchor ?? bar.querySelector<HTMLElement>(".pill.active") ?? bar;
    showShellMenu(a, {
      projectName: p ? (p.project ?? "Projects") : "Projects",
      defaultShell: settings.defaultShell,
      canSplit: !!p,
      onPick: (s) => {
        if (p) void openPaneIn({ project: p.project, projectPath: p.projectPath, cwd: p.projectPath, shell: s });
        else void openProject(proj ?? null, s, { forceNew: true });
      },
      onSplit: () => void splitFocused("row"),
      shortcuts,
      onShortcut: (name) => {
        // Typed without Enter, like picking it in Ctrl+P, so arguments can follow.
        const view = app.focusedView();
        view?.term.input(`${name} `, true);
        view?.focus();
      },
      onClose: focusActive,
    });
  }

  function openVsCodeForActive() {
    const p = focusedPane();
    const path = p?.projectPath ?? settings.projectsRoot;
    if (!path) return;
    backend.openVsCode(path).catch((e) => toast(String(e)));
  }

  async function updateSettings(s: Settings) {
    const rootChanged = s.projectsRoot !== settings.projectsRoot;
    settings = s;
    await backend.settingsSet(s);
    if (rootChanged) await reloadProjects();
    render();
  }

  async function reloadProjects() {
    try {
      projects = await backend.projectsList();
      projectsProblem = settings.projectsRoot ? null : "none-chosen";
    } catch (e) {
      projects = [];
      projectsProblem = String(e);
    }
    render();
    app.hooks.onProjectsChanged?.();
  }

  function render() {
    const c = compact();
    document.body.classList.toggle("compact", c);
    document.body.classList.toggle("mode-keys", settings.inputMode === "keys");
    document.body.classList.toggle("mode-mouse", settings.inputMode === "mouse");

    renderBottomBar(
      bar,
      ws,
      { mode: settings.inputMode, compact: c, colorOf, renamingTab: renaming },
      {
        selectTab: (id) => {
          setWs(focusTab(ws, id));
          focusActive();
        },
        closeTab,
        home: () => app.hooks.showStart?.(),
        plus: (b) => newTerminalMenu(b),
        vscode: openVsCodeForActive,
        settings: () => app.hooks.showSettings?.(),
        setMode: (m) => app.setMode(m),
        startRename: (id) => {
          renaming = id;
          render();
        },
        finishRename: (id, name) => {
          renaming = null;
          setWs(name === null ? ws : renameTab(ws, id, name));
          focusActive();
        },
      },
    );

    // Park every pane, then lay out the active tab's panes.
    const t = activeTab(ws);
    const visible = new Set(t ? panesOf(t.layout) : []);
    for (const [id, rec] of recs) {
      if (!visible.has(id) && rec.el.parentElement !== parking) parking.appendChild(rec.el);
      const pane = ws.panes[id];
      const multi = visible.size > 1 && visible.has(id);
      rec.el.classList.toggle("focused", multi && t?.focusedPane === id);
      rec.header.hidden = !multi;
      if (pane) rec.header.textContent = `${folderOf(pane) || pane.project || "Projects"} · ${SHELL_NAMES[pane.shell].replace("Command Prompt", "CMD")}`;
      rec.view.setFont(terminalFont(settings, c));
    }
    if (t) {
      const els = new Map<string, HTMLElement>();
      for (const id of visible) {
        const rec = recs.get(id);
        if (rec) els.set(id, rec.el);
      }
      const tabId = t.id;
      renderPaneLayout(stage, t.layout, els, window.innerWidth, (path, ratio, done) => {
        if (done) setWs(setSplitRatio(ws, tabId, path, ratio));
        else visible.forEach((id) => fitPane(id));
      });
    } else {
      stage.replaceChildren();
    }
    requestAnimationFrame(() => visible.forEach((id) => fitPane(id)));
  }

  window.addEventListener("resize", () => render());

  const app: App = {
    ws: () => ws,
    settings: () => settings,
    projects: () => projects,
    projectsProblem: () => projectsProblem,
    openProject,
    split: splitFocused,
    closeFocusedPane,
    focusTab: (i) => {
      setWs(focusTabIndex(ws, i));
      focusActive();
    },
    focusTabId: (id) => {
      setWs(focusTab(ws, id));
      focusActive();
    },
    moveFocus: (d) => {
      setWs(moveFocus(ws, d));
      focusActive();
    },
    setMode: (m) => {
      void updateSettings({ ...settings, inputMode: m });
      focusActive();
    },
    startRename: () => {
      renaming = ws.activeTab;
      render();
    },
    newTerminalMenu,
    openVsCodeForActive,
    focusedView: () => {
      const t = activeTab(ws);
      return t ? recs.get(t.focusedPane)?.view : undefined;
    },
    focusedPane,
    updateSettings,
    reloadProjects,
    render,
    zoom: (dir) => {
      const size = zoomedSize(settings.fontSize, dir);
      if (size !== settings.fontSize) void updateSettings({ ...settings, fontSize: size });
    },
    paneEl: (id) => recs.get(id)?.el,
    evenSplits: () => {
      if (ws.activeTab) setWs(evenSplits(ws, ws.activeTab));
    },
    writeToPane: (id, text) => {
      const rec = recs.get(id);
      if (!rec) return;
      rec.view.term.paste(text);
      rec.view.focus();
    },
    hooks: {},
    allViews: () => [...recs.values()].map((r) => r.view),
    replaceWorkspace: async (next) => {
      for (const id of [...recs.keys()]) disposePane(id);
      ws = next;
      for (const id of Object.keys(ws.panes)) await start(ws.panes[id]);
      setWs(ws);
      focusActive();
    },
  };

  await reloadProjects();
  void listen("projects-changed", () => void reloadProjects());
  for (const w of await backend.appWarnings()) toast(w);
  return app;
}

function sameFolder(a: string, b: string): boolean {
  const n = (s: string) => s.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  return n(a) === n(b);
}

