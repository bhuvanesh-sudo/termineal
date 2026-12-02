// Phase 1: one PowerShell terminal filling the window (throughput test).
import "./styles/base.css";
import { homeDir } from "@tauri-apps/api/path";
import { createTerminalView } from "./term/terminal-view";
import { spawnPty } from "./term/pty-client";

async function start() {
  const host = document.createElement("div");
  host.className = "term-host";
  document.getElementById("app")!.appendChild(host);

  const view = createTerminalView(host);
  const { cols, rows } = view.fit();
  const pty = await spawnPty({
    id: "main",
    launch: { program: "powershell.exe", args: ["-NoLogo"] },
    cwd: await homeDir(),
    cols,
    rows,
    onData: (b) => view.write(b),
  });
  view.onInput((s) => void pty.write(s));
  pty.onExit((code) => view.write(new TextEncoder().encode(`\r\n[process exited with code ${code}]\r\n`)));

  new ResizeObserver(() => {
    const size = view.fit();
    void pty.resize(size.cols, size.rows);
  }).observe(host);
  view.focus();
}

start().catch((e) => {
  document.body.textContent = `Couldn't start the terminal: ${e}`;
});
