// Dropping files on a terminal types their paths in, quoted for its shell.
import { getCurrentWebview } from "@tauri-apps/api/webview";
import type { App } from "../app";
import { pathsForShell } from "./drop";

export function installDrop(app: App): void {
  try {
    void getCurrentWebview().onDragDropEvent((e) => {
      if (e.payload.type !== "drop" || !e.payload.paths.length) return;
      const dpr = window.devicePixelRatio || 1;
      const { x, y } = e.payload.position;
      const hit = document.elementFromPoint(x / dpr, y / dpr)?.closest<HTMLElement>("[data-pane]");
      const id = hit?.dataset.pane ?? app.focusedPane()?.id;
      const pane = id ? app.ws().panes[id] : undefined;
      if (pane) app.writeToPane(pane.id, pathsForShell(e.payload.paths, pane.shell));
    });
  } catch {
    // Not running in Tauri (browser preview).
  }
}
