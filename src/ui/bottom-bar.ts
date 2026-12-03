// The bar at the bottom: tab pills, and in mouse mode the buttons.
import { tabLabel } from "../model/labels";
import { panesOf, type Workspace } from "../model/workspace";
import type { InputMode } from "../backend";
import { icons } from "./icons";
import { showMenu } from "./menu";

export interface BarOptions {
  mode: InputMode;
  compact: boolean;
  /** The project colour for a project name (null → neutral dot). */
  colorOf: (project: string | null) => string | null;
  renamingTab: string | null;
}

export interface BarHandlers {
  selectTab(tabId: string): void;
  closeTab(tabId: string): void;
  home(): void;
  plus(anchor: HTMLElement): void;
  vscode(): void;
  settings(): void;
  setMode(m: InputMode): void;
  startRename(tabId: string): void;
  finishRename(tabId: string, name: string | null): void;
}

export const NEUTRAL_DOT = "#8a8390";

function button(cls: string, label: string, html: string, onClick: (el: HTMLButtonElement) => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.className = cls;
  b.setAttribute("aria-label", label);
  b.title = label;
  b.innerHTML = html;
  b.addEventListener("click", () => onClick(b));
  return b;
}

export function renderBottomBar(host: HTMLElement, ws: Workspace, o: BarOptions, h: BarHandlers): void {
  host.replaceChildren();
  host.className = `bottom-bar ${o.mode === "mouse" ? "bar-mouse" : "bar-keys"}`;
  const mouse = o.mode === "mouse";

  if (mouse) host.appendChild(button("bar-btn", "Start screen (Alt+H)", icons.home, () => h.home()));

  const pills = document.createElement("div");
  pills.className = "pills";
  host.appendChild(pills);

  const pillEls: HTMLElement[] = [];
  ws.tabs.forEach((tab, i) => {
    const pill = document.createElement("div");
    pill.className = "pill" + (tab.id === ws.activeTab ? " active" : "");
    pill.dataset.tab = tab.id;
    const firstPane = ws.panes[panesOf(tab.layout)[0]];
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = o.colorOf(firstPane?.project ?? null) ?? NEUTRAL_DOT;
    pill.appendChild(dot);

    if (o.renamingTab === tab.id) {
      const input = document.createElement("input");
      input.className = "pill-rename";
      input.value = tab.customName ?? "";
      input.placeholder = tabLabel(ws, { ...tab, customName: undefined }, o.compact);
      input.setAttribute("aria-label", "Tab name");
      let done = false;
      const finish = (name: string | null) => {
        if (done) return;
        done = true;
        h.finishRename(tab.id, name);
      };
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(input.value);
        if (e.key === "Escape") finish(null);
      });
      input.addEventListener("blur", () => finish(input.value));
      pill.appendChild(input);
      setTimeout(() => input.focus());
    } else {
      const label = document.createElement("span");
      label.className = "pill-label";
      label.textContent = `${i + 1} ${tabLabel(ws, tab, o.compact)}`;
      pill.appendChild(label);
      if (tab.activity) {
        const a = document.createElement("span");
        a.className = `pill-activity ${tab.activity}`;
        a.title = tab.activity === "done" ? "Finished" : "New output";
        a.setAttribute("aria-label", a.title);
        pill.appendChild(a);
      }
      pill.addEventListener("click", () => h.selectTab(tab.id));
      pill.addEventListener("dblclick", () => h.startRename(tab.id));
    }
    if (mouse) {
      const x = button("pill-close", "Close tab", icons.close, () => h.closeTab(tab.id));
      x.addEventListener("click", (e) => e.stopPropagation());
      pill.appendChild(x);
    }
    pills.appendChild(pill);
    pillEls.push(pill);
  });

  if (mouse) pills.appendChild(button("bar-btn plus", "New terminal (Ctrl+T)", icons.plus, (b) => h.plus(b)));

  const more = document.createElement("button");
  more.className = "pill more";
  more.hidden = true;
  pills.appendChild(more);

  const right = document.createElement("div");
  right.className = "bar-right";
  if (mouse) {
    right.append(
      button("bar-btn", "Settings (Ctrl+,)", icons.gear, () => h.settings()),
      button(o.compact ? "bar-btn" : "bar-btn wide", "Open in VS Code (Alt+V)", o.compact ? icons.vscode : `${icons.vscode}<span>VS Code</span>`, () => h.vscode()),
    );
    const seg = document.createElement("div");
    seg.className = "segmented";
    seg.setAttribute("role", "group");
    seg.setAttribute("aria-label", "Input mode");
    if (o.compact) {
      seg.appendChild(button("bar-btn", "Switch to keys-only mode (F1)", icons.keyboard, () => h.setMode("keys")));
    } else {
      const m = button("seg on", "Mouse mode", "Mouse", () => h.setMode("mouse"));
      const k = button("seg", "Keys-only mode (F1)", "Keys", () => h.setMode("keys"));
      seg.append(m, k);
    }
    right.appendChild(seg);
  } else {
    const hint = document.createElement("span");
    hint.className = "bar-hint";
    hint.textContent = o.compact ? "F1 mouse" : "Ctrl+1..9 switch · Ctrl+T new · F1 mouse mode";
    right.appendChild(hint);
  }
  host.appendChild(right);

  // Fold pills that don't fit into "+N", keeping the active one visible.
  requestAnimationFrame(() => {
    const hidden: HTMLElement[] = [];
    const overflowing = () => pills.scrollWidth > pills.clientWidth + 1;
    if (!overflowing()) return;
    more.hidden = false;
    for (let i = pillEls.length - 1; i >= 0 && overflowing(); i--) {
      const p = pillEls[i];
      if (p.classList.contains("active")) continue;
      p.hidden = true;
      hidden.unshift(p);
      more.textContent = `+${hidden.length}`;
    }
    more.setAttribute("aria-label", `${hidden.length} more tabs`);
    more.onclick = () =>
      showMenu(
        more,
        hidden.map((p) => ({
          label: p.querySelector(".pill-label")?.textContent ?? "",
          action: () => h.selectTab(p.dataset.tab!),
        })),
      );
  });
}
