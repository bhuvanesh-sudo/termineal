// Project Terminal front end entry.
import "./styles/base.css";
import "./styles/compact.css";
import { createApp } from "./app";
import { installInput } from "./input/install";
import { installPalette } from "./ui/palette";
import { installLook } from "./look/theme";
import { firstRun, installSettings } from "./ui/settings-screen";
import { installSessionSaving, restoreLastSession } from "./session-sync";

async function boot() {
  const app = await createApp(document.getElementById("app")!);
  const look = installLook(app);
  await look.refresh();
  installPalette(app);
  installSettings(app, look.refresh);
  await installInput(app);
  await firstRun(app, look.refresh);
  await restoreLastSession(app);
  installSessionSaving(app);
  if (app.ws().tabs.length === 0) app.hooks.showStart?.();
}

boot().catch((e) => {
  document.body.textContent = `Project Terminal couldn't start: ${e}`;
});
