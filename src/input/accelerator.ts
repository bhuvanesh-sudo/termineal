// Turns a key press into a global-shortcut accelerator ("Ctrl+Alt+KeyT").
// Uses the physical key (e.code), so it works the same on any layout.

interface KeyLike {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

const MODIFIER_CODES = /^(Control|Alt|Shift|Meta|OS)(Left|Right)?$/;

export function acceleratorFrom(e: KeyLike): string | null {
  if (MODIFIER_CODES.test(e.code)) return null;
  const mods = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super"].filter(Boolean) as string[];
  const isFKey = /^F([1-9]|1[0-9]|2[0-4])$/.test(e.code);
  if (mods.length === 0 && !isFKey) return null;
  return [...mods, e.code].join("+");
}

const NAMES: Record<string, string> = {
  Super: "Win",
  Backquote: "`",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
};

export function prettyAccelerator(acc: string): string {
  if (!acc) return "Not set";
  return acc
    .split("+")
    .map((p) => NAMES[p] ?? p.replace(/^Key/, "").replace(/^Digit/, "").replace(/^Arrow/, ""))
    .join(" + ");
}
