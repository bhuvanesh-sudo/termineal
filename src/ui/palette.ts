// The search card shared by the start screen and the Ctrl+P palette.
import { listen } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import type { App } from "../app";
import { backend, type Project, type Shortcut } from "../backend";
import { buildItems, enterAction, relativeTime, type PaletteItem } from "../model/palette-items";
import { activeTab, type ShellKind } from "../model/workspace";
import { NEUTRAL_DOT } from "./bottom-bar";
import { showColorPicker } from "./color-picker";
import { icons } from "./icons";
import { showMenu } from "./menu";
import { SHELL_NAMES } from "./shell-menu";
import { toast } from "./toast";

type Mode = "start" | "palette";

export function installPalette(app: App): void {
  let shortcuts: Shortcut[] = [];
  const loadShortcuts = () =>
    backend
      .shortcutsList()
      .then((s) => (shortcuts = s))
      .catch(() => {});
  void loadShortcuts();

  let openEl: HTMLElement | null = null;
  let mode: Mode = "palette";
  let query = "";
  let selected = 0;
  let items: PaletteItem[] = [];
  let popupOpen = false;

  const activeProject = (): Project | null | undefined => {
    const p = app.focusedPane();
    if (!p) return undefined;
    return p.project === null ? null : app.projects().find((x) => x.name === p.project) ?? null;
  };

  function close(refocus = true) {
    openEl?.remove();
    openEl = null;
    document.body.classList.remove("start-open");
    if (refocus) app.focusedView()?.focus();
  }

  async function chooseFolder() {
    const dir = await openDialog({ directory: true, title: "Choose your projects folder" });
    if (typeof dir === "string") {
      await app.updateSettings({ ...app.settings(), projectsRoot: dir });
      refresh();
    }
  }

  function typeIntoTerminal(text: string) {
    const v = app.focusedView();
    if (v) {
      v.term.input(text, true);
      v.focus();
    }
  }

  async function activate(item: PaletteItem, shift: boolean) {
    switch (item.kind) {
      case "settings":
        close(false);
        return app.hooks.showSettings?.();
      case "shortcut":
        close();
        if (!app.focusedView()) await app.openProject(null);
        return typeIntoTerminal(`${item.shortcut!.name} `);
      case "new-terminal":
        close();
        return app.openProject(item.project ?? null, item.shell, { forceNew: true });
      default: {
        const a = enterAction(app.ws(), item, shift);
        close();
        if (a.kind === "focus") return app.focusTabId(a.tabId);
        return app.openProject(item.project ?? null, undefined, { forceNew: a.forceNew });
      }
    }
  }

  function pickShell(item: PaletteItem, row: HTMLElement) {
    if (item.kind !== "project" && item.kind !== "projects-root") return;
    popupOpen = true;
    showMenu(
      row,
      (["powerShell", "gitBash", "cmd"] as ShellKind[]).map((s) => ({
        label: SHELL_NAMES[s],
        hint: s === app.settings().defaultShell ? "default" : undefined,
        action: () => {
          close();
          void app.openProject(item.project ?? null, s, { forceNew: true });
        },
      })),
      { title: `Open ${item.project?.name ?? "Projects folder"} in…`, onClose: () => (popupOpen = false) },
    );
  }

  function pickColor(item: PaletteItem, row: HTMLElement) {
    if (item.kind !== "project" || !item.project) return;
    const p = item.project;
    popupOpen = true;
    showColorPicker(
      row,
      p.color,
      (c) =>
        void backend
          .projectColorSet(p.name, c)
          .then(() => app.reloadProjects())
          .catch((e) => toast(String(e))),
      () => {
        popupOpen = false;
        openEl?.querySelector<HTMLInputElement>(".pal-input")?.focus();
      },
    );
  }

  function rowFor(item: PaletteItem, i: number): HTMLElement {
    const row = document.createElement("div");
    row.className = "pal-row" + (i === selected ? " sel" : "");
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", String(i === selected));
    const lead = document.createElement("span");
    lead.className = "pal-lead";
    if (item.kind === "project") {
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.style.background = item.project?.color ?? NEUTRAL_DOT;
      lead.append(item.hotkey ? document.createTextNode(item.hotkey) : "", dot);
    } else {
      lead.innerHTML = item.kind === "projects-root" ? icons.folder : item.kind === "settings" ? icons.gear : icons.terminal;
    }
    const label = document.createElement("span");
    label.className = "pal-label";
    label.textContent = item.label;
    if (item.project?.pinned) {
      const pin = document.createElement("span");
      pin.className = "pal-pin";
      pin.innerHTML = icons.pin;
      pin.title = "Pinned";
      label.append(pin);
    }
    const detail = document.createElement("span");
    detail.className = "pal-detail";
    if (item.kind === "project") detail.textContent = item.project?.hidden ? "hidden" : relativeTime(item.project?.lastOpened ?? null, Date.now());
    row.append(lead, label, detail);
    row.addEventListener("mousemove", () => {
      if (selected !== i) {
        selected = i;
        paintSelection();
      }
    });
    row.addEventListener("click", (e) => void activate(item, e.shiftKey));
    row.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      projectMenu(item, row);
    });
    return row;
  }

  /** Right-click, Shift+F10 or the menu key on a project. */
  function projectMenu(item: PaletteItem, row: HTMLElement) {
    if (item.kind !== "project" || !item.project) return;
    const p = item.project;
    const update = (op: Promise<void>) => void op.then(() => app.reloadProjects()).catch((err) => toast(String(err)));
    popupOpen = true;
    showMenu(
      row,
      [
        { label: "Open in…", action: () => pickShell(item, row) },
        { label: "Open in VS Code", action: () => void backend.openVsCode(p.path).catch((err) => toast(String(err))) },
        { label: "", divider: true },
        { label: p.pinned ? "Unpin" : "Pin to top", icon: icons.pin, action: () => update(backend.projectPin(p.name, !p.pinned)) },
        { label: p.hidden ? "Show in list" : "Hide from list", hint: p.hidden ? undefined : "still searchable", action: () => update(backend.projectHide(p.name, !p.hidden)) },
        { label: "", divider: true },
        { label: "Set colour…", action: () => pickColor(item, row) },
        { label: "Clear colour", action: () => update(backend.projectColorSet(p.name, null)) },
      ],
      { onClose: () => (popupOpen = false) },
    );
  }

  function paintSelection() {
    openEl?.querySelectorAll(".pal-row").forEach((r, i) => {
      r.classList.toggle("sel", i === selected);
      r.setAttribute("aria-selected", String(i === selected));
      if (i === selected) (r as HTMLElement).scrollIntoView({ block: "nearest" });
    });
  }

  function refresh() {
    if (!openEl) return;
    items = buildItems(query, app.projects(), shortcuts, app.ws(), activeProject());
    selected = Math.min(selected, Math.max(0, items.length - 1));
    const list = openEl.querySelector<HTMLElement>(".pal-list")!;
    list.replaceChildren();
    const problem = app.projectsProblem();
    if (problem && !query) {
      const note = document.createElement("div");
      note.className = "pal-note";
      const text = document.createElement("span");
      text.textContent = problem === "none-chosen" ? "Choose your projects folder to see your projects here." : problem;
      const btn = document.createElement("button");
      btn.className = "btn primary";
      btn.textContent = "Choose folder";
      btn.addEventListener("click", () => void chooseFolder());
      note.append(text, btn);
      list.appendChild(note);
    }
    items.forEach((it, i) => {
      if (mode === "start" && !query && it.kind === "project" && it.hotkey === "1") {
        const h = document.createElement("div");
        h.className = "pal-section";
        h.textContent = "Last opened";
        list.appendChild(h);
      }
      list.appendChild(rowFor(it, i));
    });
    if (items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "pal-empty";
      empty.textContent = "Nothing matches.";
      list.appendChild(empty);
    }
    const sub = openEl.querySelector<HTMLElement>(".start-sub");
    if (sub) {
      const now = new Date();
      const day = now.toLocaleDateString(undefined, { weekday: "long" });
      const time = now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
      const n = app.projects().length;
      sub.textContent = `${day}, ${time} · ${n} project${n === 1 ? "" : "s"}${app.settings().projectsRoot ? ` in ${app.settings().projectsRoot}` : ""}`;
    }
  }

  function show(m: Mode) {
    close(false);
    mode = m;
    query = "";
    selected = mode === "start" && app.projects().length > 0 ? 1 : 0;
    const el = document.createElement("div");
    el.className = m === "start" ? "start-screen" : "palette-overlay";
    el.innerHTML = `
      ${m === "start" ? '<div class="start-head"><span class="start-mark">❯_</span><span class="start-sub"></span></div>' : ""}
      <div class="pal-card" role="dialog" aria-label="${m === "start" ? "Start" : "Search"}">
        <label class="pal-input-row"><span class="pal-caret">›</span><input class="pal-input" spellcheck="false" autocomplete="off" placeholder="${m === "start" ? "Type a project…" : "Search projects, shells, shortcuts…"}"></label>
        <div class="pal-list" role="listbox"></div>
        <div class="pal-foot">${m === "start" ? "1–9 jump in · " : ""}Enter open · Shift+Enter new · Tab shell · Alt+V code · Ctrl+I colour</div>
      </div>`;
    document.body.appendChild(el);
    if (m === "start") document.body.classList.add("start-open");
    openEl = el;
    const input = el.querySelector<HTMLInputElement>(".pal-input")!;
    input.addEventListener("input", () => {
      query = input.value;
      selected = 0;
      refresh();
    });
    input.addEventListener("keydown", onKey);
    if (m === "palette") {
      el.addEventListener("mousedown", (e) => {
        if (e.target === el) close();
      });
    }
    refresh();
    input.focus();
  }

  function onKey(e: KeyboardEvent) {
    if (popupOpen) return;
    const input = e.target as HTMLInputElement;
    const row = () => openEl?.querySelectorAll<HTMLElement>(".pal-row")[selected];
    const item = items[selected];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (items.length) selected = (selected + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      paintSelection();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (item) void activate(item, e.shiftKey);
    } else if (e.key === "Tab") {
      e.preventDefault();
      if (item && row()) pickShell(item, row()!);
    } else if (e.altKey && e.key.toLowerCase() === "v") {
      e.preventDefault();
      const path = item?.project?.path ?? (item?.kind === "projects-root" ? app.settings().projectsRoot : null);
      if (path) void backend.openVsCode(path).catch((err) => toast(String(err)));
    } else if (e.ctrlKey && e.key.toLowerCase() === "i") {
      e.preventDefault();
      if (item && row()) pickColor(item, row()!);
    } else if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
      e.preventDefault();
      if (item && row()) projectMenu(item, row()!);
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (mode === "palette" || activeTab(app.ws())) close();
    } else if (mode === "start" && !input.value && /^[1-9]$/.test(e.key) && !e.ctrlKey && !e.altKey) {
      const hit = items.find((i) => i.hotkey === e.key);
      if (hit) {
        e.preventDefault();
        void activate(hit, false);
      }
    } else if (e.ctrlKey && e.key.toLowerCase() === "p") {
      e.preventDefault();
    }
  }

  app.hooks.showPalette = () => show("palette");
  app.hooks.showStart = () => show("start");
  const prevProjects = app.hooks.onProjectsChanged;
  app.hooks.onProjectsChanged = () => {
    prevProjects?.();
    void loadShortcuts().then(refresh);
  };
  void listen<{ warning: string | null }>("shortcuts-changed", (e) => {
    if (e.payload.warning) toast(e.payload.warning);
    void loadShortcuts().then(refresh);
  });
}
