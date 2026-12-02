// Keeps session.json in step with the open tabs, and restores it at startup.
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { App } from "./app";
import { backend } from "./backend";
import { restoreSession, serializeSession, sessionPaths, type SessionData } from "./model/session";
import { newId, type Workspace } from "./model/workspace";
import { toast } from "./ui/toast";

const SAVE_DELAY_MS = 1000;

export function installSessionSaving(app: App): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: Workspace | null = null;

  const flush = async () => {
    clearTimeout(timer);
    if (!pending) return;
    const ws = pending;
    pending = null;
    try {
      await backend.sessionSet(JSON.stringify(serializeSession(ws)));
    } catch (e) {
      console.warn(e);
    }
  };

  const prev = app.hooks.onWorkspaceChanged;
  app.hooks.onWorkspaceChanged = (ws) => {
    prev?.(ws);
    pending = ws;
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  // Save straight away when the window closes, so the last second isn't lost.
  void getCurrentWindow().onCloseRequested(async () => {
    await flush();
  });
}

/** Restores the last session if the setting is on. Returns true when tabs were opened. */
export async function restoreLastSession(app: App): Promise<boolean> {
  if (!app.settings().restoreSession) return false;
  let data: SessionData;
  try {
    const raw = await backend.sessionGet();
    if (!raw) return false;
    data = JSON.parse(raw) as SessionData;
  } catch {
    toast("The saved session couldn't be read, so you're starting fresh.");
    return false;
  }
  let ws: Workspace;
  try {
    const root = app.settings().projectsRoot;
    const paths = sessionPaths(data);
    const toCheck = root ? [...paths, root] : paths;
    const found = toCheck.length ? await backend.pathExists(toCheck) : [];
    const existing = new Set(toCheck.filter((_, i) => found[i]));
    const byName = new Map(app.projects().map((p) => [p.name.toLowerCase(), p.path]));
    ws = restoreSession(data, {
      // Panes in the projects folder itself are dropped when that folder is gone.
      projectPath: (name) => (name === null ? (root && existing.has(root) ? root : null) : byName.get(name.toLowerCase()) ?? null),
      exists: (p) => existing.has(p),
      newId,
      now: Date.now(),
    });
  } catch {
    toast("The saved session couldn't be read, so you're starting fresh.");
    return false;
  }
  if (ws.tabs.length === 0) return false;
  await app.replaceWorkspace(ws);
  return true;
}
