// termineal front end entry.
import "./styles/base.css";
import "./styles/compact.css";
import { createApp } from "./app";
import { installInput } from "./input/install";
import { installPalette } from "./ui/palette";
import { installLook } from "./look/theme";
import { firstRun, installSettings } from "./ui/settings-screen";
import { installSessionSaving, restoreLastSession } from "./session-sync";
import { installFindBar } from "./ui/find-bar";
import { installDrop } from "./term/drop-install";
import { installGlobalHotkey } from "./input/global-hotkey";

async function boot() {
  const app = await createApp(document.getElementById("app")!);
  const look = installLook(app);
  await look.refresh();
  installPalette(app);
  installSettings(app, look.refresh);
  installFindBar(app);
  installDrop(app);
  void installGlobalHotkey(app).catch(() => {});
  await installInput(app);
  await firstRun(app, look.refresh);
  await restoreLastSession(app);
  installSessionSaving(app);
  if (app.ws().tabs.length === 0) app.hooks.showStart?.();
}

boot().catch((e) => {
  document.body.textContent = `termineal couldn't start: ${e}`;
});
