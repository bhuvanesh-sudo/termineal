// One xterm.js terminal, sized to its host element.
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebglAddon } from "@xterm/addon-webgl";
import "@xterm/xterm/css/xterm.css";

export interface TerminalView {
  term: Terminal;
  write(bytes: Uint8Array): void;
  fit(): { cols: number; rows: number };
  focus(): void;
  onInput(cb: (s: string) => void): void;
  dispose(): void;
}

export function createTerminalView(host: HTMLElement): TerminalView {
  const term = new Terminal({
    fontFamily: "JetBrains Mono, ui-monospace, monospace",
    fontSize: 13,
    scrollback: 10000,
    allowTransparency: true,
    cursorBlink: true,
    theme: { background: "#00000000" },
  });
  const fitAddon = new FitAddon();
  term.loadAddon(fitAddon);
  term.open(host);
  try {
    const webgl = new WebglAddon();
    webgl.onContextLoss(() => webgl.dispose());
    term.loadAddon(webgl);
  } catch {
    // No WebGL: xterm's DOM renderer is used instead.
  }

  return {
    term,
    write: (bytes) => term.write(bytes),
    fit: () => {
      try {
        fitAddon.fit();
      } catch {
        // Host not laid out yet; keep the current size.
      }
      return { cols: term.cols, rows: term.rows };
    },
    focus: () => term.focus(),
    onInput: (cb) => {
      term.onData(cb);
    },
    dispose: () => term.dispose(),
  };
}
