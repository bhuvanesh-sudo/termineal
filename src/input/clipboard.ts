// Copy and paste work the same in every shell.
import type { KeyLike } from "./keymap";

export function clipboardDecision(e: KeyLike, hasSelection: boolean): "copy" | "paste" | "pass" {
  const key = e.key.toLowerCase();
  if (e.ctrlKey && e.shiftKey && !e.altKey && key === "c") return "copy";
  if (e.ctrlKey && !e.shiftKey && !e.altKey && key === "c") return hasSelection ? "copy" : "pass";
  if (e.ctrlKey && !e.altKey && key === "v") return "paste";
  if (e.shiftKey && !e.ctrlKey && !e.altKey && key === "insert") return "paste";
  return "pass";
}

/** True when the text, minus one trailing newline, still has a newline. */
export function needsPasteConfirm(text: string): boolean {
  return /\r?\n/.test(text.replace(/\r?\n$/, ""));
}
