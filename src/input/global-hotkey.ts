// The optional show/hide hotkey that works from any app. Off until the
// person records one in Settings.
import { register, unregister } from "@tauri-apps/plugin-global-shortcut";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { App } from "../app";
import { prettyAccelerator } from "./accelerator";
import { toast } from "../ui/toast";

let current = "";

async function toggleWindow() {
  const w = getCurrentWindow();
  const [visible, focused, minimized] = await Promise.all([w.isVisible(), w.isFocused(), w.isMinimized()]);
  if (visible && focused && !minimized) {
    await w.hide();
  } else {
    await w.show();
    if (minimized) await w.unminimize();
    await w.setFocus();
  }
}

/** Swaps the registered hotkey. Returns false (and keeps the old one) if the new key can't be used. */
export async function setGlobalHotkey(acc: string): Promise<boolean> {
  if (acc === current) return true;
  if (acc) {
    try {
      await register(acc, (e) => {
        if (e.state === "Pressed") void toggleWindow();
      });
    } catch (e) {
      toast(`Couldn't use ${prettyAccelerator(acc)}: another app may already use it. (${e})`);
      return false;
    }
  }
  if (current) await unregister(current).catch(() => {});
  current = acc;
  return true;
}

export async function installGlobalHotkey(app: App): Promise<void> {
  const acc = app.settings().globalHotkey;
  if (acc && !(await setGlobalHotkey(acc).catch(() => false))) {
    // Leave the setting alone; the person may free the key and restart.
  }
}
