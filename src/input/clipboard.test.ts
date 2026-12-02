import { expect, test } from "vitest";
import { clipboardDecision, needsPasteConfirm } from "./clipboard";
import type { KeyLike } from "./keymap";

const k = (o: { ctrl?: boolean; shift?: boolean; alt?: boolean; key: string }): KeyLike => ({
  ctrlKey: !!o.ctrl,
  shiftKey: !!o.shift,
  altKey: !!o.alt,
  metaKey: false,
  key: o.key,
});

test("clipboard", () => {
  expect(clipboardDecision(k({ ctrl: true, key: "c" }), true)).toBe("copy");
  expect(clipboardDecision(k({ ctrl: true, key: "c" }), false)).toBe("pass");
  expect(clipboardDecision(k({ ctrl: true, shift: true, key: "C" }), false)).toBe("copy");
  expect(clipboardDecision(k({ ctrl: true, key: "v" }), false)).toBe("paste");
  expect(clipboardDecision(k({ shift: true, key: "Insert" }), false)).toBe("paste");
  expect(clipboardDecision(k({ key: "a" }), true)).toBe("pass");
  expect(needsPasteConfirm("ls\n")).toBe(false);
  expect(needsPasteConfirm("ls")).toBe(false);
  expect(needsPasteConfirm("a\r\nb\r\n")).toBe(true);
  expect(needsPasteConfirm("a\nb")).toBe(true);
});
