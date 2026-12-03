// App shortcuts. Every key goes to the app first; anything not listed here
// goes to the shell. Defaults avoid keys shells need (Ctrl+W, Home, …).

export type Action =
  | "palette"
  | "newTerminal"
  | "closePane"
  | "splitRight"
  | "splitDown"
  | "focusLeft"
  | "focusRight"
  | "focusUp"
  | "focusDown"
  | "startScreen"
  | "openVsCode"
  | "toggleMode"
  | "openSettings"
  | "renameTab"
  | "find"
  | "zoomIn"
  | "zoomOut"
  | "zoomReset"
  | "evenSplits"
  | `jumpTab${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;

export interface Combo {
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  key: string;
}

export interface KeyLike {
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  key: string;
}

export const DEFAULT_BINDINGS: Record<Action, string> = {
  palette: "Ctrl+P",
  newTerminal: "Ctrl+T",
  closePane: "Ctrl+Shift+W",
  splitRight: "Ctrl+Shift+D",
  splitDown: "Ctrl+Shift+E",
  focusLeft: "Alt+Left",
  focusRight: "Alt+Right",
  focusUp: "Alt+Up",
  focusDown: "Alt+Down",
  startScreen: "Alt+H",
  openVsCode: "Alt+V",
  toggleMode: "F1",
  openSettings: "Ctrl+,",
  renameTab: "F2",
  find: "Ctrl+F",
  zoomIn: "Ctrl+=",
  zoomOut: "Ctrl+-",
  zoomReset: "Ctrl+0",
  evenSplits: "Ctrl+Alt+=",
  jumpTab1: "Ctrl+1",
  jumpTab2: "Ctrl+2",
  jumpTab3: "Ctrl+3",
  jumpTab4: "Ctrl+4",
  jumpTab5: "Ctrl+5",
  jumpTab6: "Ctrl+6",
  jumpTab7: "Ctrl+7",
  jumpTab8: "Ctrl+8",
  jumpTab9: "Ctrl+9",
};

const NAMED: Record<string, string> = {
  left: "arrowleft",
  right: "arrowright",
  up: "arrowup",
  down: "arrowdown",
  esc: "escape",
  escape: "escape",
  home: "home",
  end: "end",
  pageup: "pageup",
  pagedown: "pagedown",
  tab: "tab",
  enter: "enter",
  space: " ",
  insert: "insert",
  delete: "delete",
  backspace: "backspace",
};

function keyName(token: string): string | null {
  const t = token.toLowerCase();
  if (t.length === 1) return t;
  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(t)) return t;
  return NAMED[t] ?? null;
}

export function parseCombo(s: string): Combo | null {
  const raw = s.trim();
  if (!raw) return null;
  // "Ctrl++" means the plus key.
  const tokens = raw.endsWith("++") ? [...raw.slice(0, -2).split("+"), "+"] : raw.split("+");
  const combo: Combo = { ctrl: false, shift: false, alt: false, key: "" };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i].trim();
    const last = i === tokens.length - 1;
    const lower = t.toLowerCase();
    if (!last) {
      if (lower === "ctrl" || lower === "control") combo.ctrl = true;
      else if (lower === "shift") combo.shift = true;
      else if (lower === "alt") combo.alt = true;
      else return null;
      continue;
    }
    const k = keyName(t);
    if (!k) return null;
    combo.key = k;
  }
  return combo.key ? combo : null;
}

function eventKey(e: KeyLike): string {
  return e.key === " " ? " " : e.key.toLowerCase();
}

export function loadBindings(json: string | null): { bindings: Record<Action, Combo>; warning?: string } {
  const bindings = {} as Record<Action, Combo>;
  for (const [a, c] of Object.entries(DEFAULT_BINDINGS)) bindings[a as Action] = parseCombo(c)!;
  if (json === null) return { bindings };
  let user: Record<string, unknown>;
  try {
    const parsed = JSON.parse(json);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not an object");
    user = parsed;
  } catch {
    return { bindings, warning: "keybindings.json couldn't be read, so the default keys are being used." };
  }
  const problems: string[] = [];
  for (const [name, value] of Object.entries(user)) {
    if (!(name in DEFAULT_BINDINGS)) {
      problems.push(`"${name}" isn't an action`);
      continue;
    }
    const combo = typeof value === "string" ? parseCombo(value) : null;
    if (!combo) {
      problems.push(`"${name}": "${String(value)}" isn't a key combination`);
      continue;
    }
    bindings[name as Action] = combo;
  }
  return problems.length ? { bindings, warning: `keybindings.json: ignored ${problems.join(", ")}` } : { bindings };
}

export function matchAction(e: KeyLike, b: Record<Action, Combo>): Action | null {
  const key = eventKey(e);
  for (const [action, c] of Object.entries(b) as [Action, Combo][]) {
    if (c.key === key && c.ctrl === e.ctrlKey && c.shift === e.shiftKey && c.alt === e.altKey) return action;
  }
  return null;
}
