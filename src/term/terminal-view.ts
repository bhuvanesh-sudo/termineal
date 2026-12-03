// One xterm.js terminal, sized to its host element.
import { Terminal, type ITheme } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebglAddon } from "@xterm/addon-webgl";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { SearchAddon } from "@xterm/addon-search";
import { openUrl } from "@tauri-apps/plugin-opener";
import { shouldOpenLink } from "./links";
import "@xterm/xterm/css/xterm.css";
import { parseAppCommand, parseOsc9, type AppCommand } from "./osc";

export interface TerminalView {
  term: Terminal;
  element: HTMLElement;
  write(bytes: Uint8Array | string): void;
  fit(): { cols: number; rows: number };
  focus(): void;
  onInput(cb: (s: string) => void): void;
  onCwd(cb: (path: string) => void): void;
  onAppCommand(cb: (c: AppCommand) => void): void;
  setFont(font: { fontFamily: string; fontSize: number; lineHeight: number }): void;
  setTheme(theme: ITheme, minimumContrastRatio: number): void;
  /** Search the output; highlights matches and reports "n of m". */
  find(query: string, dir: "next" | "prev", accent: string): void;
  clearFind(): void;
  onFindResults(cb: (r: { index: number; count: number }) => void): void;
  /** Ctrl+mouse wheel over the terminal. */
  onZoom(cb: (dir: "in" | "out") => void): void;
  dispose(): void;
}

export function createTerminalView(host: HTMLElement): TerminalView {
  const term = new Terminal({
    fontFamily: '"JetBrains Mono", ui-monospace, monospace',
    fontSize: 13,
    scrollback: 10000,
    allowTransparency: true,
    cursorBlink: true,
    theme: { background: "#00000000" },
    // Needed for search highlights.
    allowProposedApi: true,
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

  // Ctrl+click opens web links (a plain click still selects text).
  term.loadAddon(
    new WebLinksAddon((event, uri) => {
      if (shouldOpenLink(event, uri)) void openUrl(uri).catch(() => {});
    }),
  );
  const search = new SearchAddon();
  term.loadAddon(search);
  const findCbs: ((r: { index: number; count: number }) => void)[] = [];
  search.onDidChangeResults((r) => {
    for (const cb of findCbs) cb({ index: r.resultIndex, count: r.resultCount });
  });

  const zoomCbs: ((d: "in" | "out") => void)[] = [];
  host.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      for (const cb of zoomCbs) cb(e.deltaY < 0 ? "in" : "out");
    },
    { capture: true, passive: false },
  );

  const cwdCbs: ((p: string) => void)[] = [];
  const cmdCbs: ((c: AppCommand) => void)[] = [];
  term.parser.registerOscHandler(9, (data) => {
    const p = parseOsc9(data);
    if (!p) return false;
    for (const cb of cwdCbs) cb(p);
    return true;
  });
  term.parser.registerOscHandler(7700, (data) => {
    const c = parseAppCommand(data);
    if (c) for (const cb of cmdCbs) cb(c);
    return true;
  });

  return {
    term,
    element: host,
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
    onCwd: (cb) => cwdCbs.push(cb),
    onAppCommand: (cb) => cmdCbs.push(cb),
    setFont: (f) => {
      if (term.options.fontFamily !== f.fontFamily) term.options.fontFamily = f.fontFamily;
      if (term.options.fontSize !== f.fontSize) term.options.fontSize = f.fontSize;
      if (term.options.lineHeight !== f.lineHeight) term.options.lineHeight = f.lineHeight;
    },
    setTheme: (theme, ratio) => {
      term.options.theme = theme;
      term.options.minimumContrastRatio = ratio;
    },
    find: (query, dir, accent) => {
      const opts = {
        decorations: {
          matchBackground: "#80808055",
          matchBorder: "#80808000",
          matchOverviewRuler: "#808080",
          activeMatchBackground: accent + "aa",
          activeMatchBorder: accent,
          activeMatchColorOverviewRuler: accent,
        },
      };
      if (!query) return search.clearDecorations();
      if (dir === "next") search.findNext(query, opts);
      else search.findPrevious(query, opts);
    },
    clearFind: () => {
      search.clearDecorations();
      term.clearSelection();
    },
    onFindResults: (cb) => findCbs.push(cb),
    onZoom: (cb) => zoomCbs.push(cb),
    dispose: () => term.dispose(),
  };
}
