// Wires keys, copy and paste into the app and every terminal.
import { readText, writeText } from "@tauri-apps/plugin-clipboard-manager";
import type { App } from "../app";
import { backend } from "../backend";
import type { TerminalView } from "../term/terminal-view";
import { confirmDialog } from "../ui/confirm-dialog";
import { isMenuOpen } from "../ui/menu";
import { toast } from "../ui/toast";
import { clipboardDecision, needsPasteConfirm } from "./clipboard";
import { DEFAULT_BINDINGS, loadBindings, matchAction, type Action, type Combo } from "./keymap";

export async function installInput(app: App): Promise<void> {
  let bindings: Record<Action, Combo> = loadBindings(null).bindings;
  try {
    await backend.configWriteIfMissing("keybindings.json", JSON.stringify(DEFAULT_BINDINGS, null, 2));
    const r = loadBindings(await backend.configRead("keybindings.json"));
    bindings = r.bindings;
    if (r.warning) toast(r.warning);
  } catch (e) {
    toast(`Couldn't load keybindings.json: ${e}`);
  }

  const run = (a: Action) => {
    switch (a) {
      case "palette":
        return app.hooks.showPalette?.();
      case "newTerminal":
        return app.newTerminalMenu();
      case "closePane":
        return app.closeFocusedPane();
      case "splitRight":
        return void app.split("row");
      case "splitDown":
        return void app.split("col");
      case "focusLeft":
        return app.moveFocus("left");
      case "focusRight":
        return app.moveFocus("right");
      case "focusUp":
        return app.moveFocus("up");
      case "focusDown":
        return app.moveFocus("down");
      case "startScreen":
        return app.hooks.showStart?.();
      case "openVsCode":
        return app.openVsCodeForActive();
      case "toggleMode":
        return app.setMode(app.settings().inputMode === "mouse" ? "keys" : "mouse");
      case "openSettings":
        return app.hooks.showSettings?.();
      case "renameTab":
        return app.startRename();
      case "find":
        return app.hooks.showFind?.();
      case "zoomIn":
        return app.zoom("in");
      case "zoomOut":
        return app.zoom("out");
      case "zoomReset":
        return app.zoom("reset");
      case "evenSplits":
        return app.evenSplits();
      default:
        return app.focusTab(Number(a.slice("jumpTab".length)));
    }
  };

  const paste = async (view: TerminalView) => {
    let text = "";
    try {
      text = (await readText()) ?? "";
    } catch {
      return;
    }
    if (!text) return;
    if (needsPasteConfirm(text)) {
      const lines = text.replace(/\r?\n$/, "").split(/\r?\n/).length;
      const ok = await confirmDialog(`Paste ${lines} lines into the terminal?`);
      view.focus();
      if (!ok) return;
    }
    view.term.paste(text);
  };

  const attach = (view: TerminalView) => {
    view.term.attachCustomKeyEventHandler((e) => {
      if (e.type !== "keydown") return true;
      const action = matchAction(e, bindings);
      if (action) {
        e.preventDefault();
        run(action);
        return false;
      }
      const clip = clipboardDecision(e, view.term.hasSelection());
      if (clip === "copy") {
        e.preventDefault();
        void writeText(view.term.getSelection());
        view.term.clearSelection();
        return false;
      }
      if (clip === "paste") {
        e.preventDefault();
        void paste(view);
        return false;
      }
      return true;
    });
    view.element.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      void paste(view);
    });
  };

  app.allViews().forEach(attach);
  const previous = app.hooks.onViewCreated;
  app.hooks.onViewCreated = (v) => {
    previous?.(v);
    attach(v);
  };

  // Keys pressed outside a terminal (start screen, empty window).
  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || isMenuOpen()) return;
    if ((e.target as HTMLElement | null)?.closest?.(".xterm, input, select, textarea")) return;
    if (app.hooks.onKey?.(e, "window")) return;
    const action = matchAction(e, bindings);
    if (action) {
      e.preventDefault();
      run(action);
    }
  });
}
