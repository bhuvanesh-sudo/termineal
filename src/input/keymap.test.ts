import { expect, test } from "vitest";
import { loadBindings, matchAction, parseCombo, type KeyLike } from "./keymap";

const k = (o: { ctrl?: boolean; shift?: boolean; alt?: boolean; key: string }): KeyLike => ({
  ctrlKey: !!o.ctrl,
  shiftKey: !!o.shift,
  altKey: !!o.alt,
  metaKey: false,
  key: o.key,
});

test("app keys vs shell keys", () => {
  const b = loadBindings(null).bindings;
  expect(matchAction(k({ ctrl: true, shift: true, key: "W" }), b)).toBe("closePane");
  expect(matchAction(k({ ctrl: true, key: "w" }), b)).toBeNull(); // bash delete-word
  expect(matchAction(k({ key: "Home" }), b)).toBeNull(); // start of line
  expect(matchAction(k({ alt: true, key: "h" }), b)).toBe("startScreen");
  expect(matchAction(k({ ctrl: true, key: "3" }), b)).toBe("jumpTab3");
  expect(matchAction(k({ key: "F1" }), b)).toBe("toggleMode");
  expect(matchAction(k({ key: "F2" }), b)).toBe("renameTab");
  expect(matchAction(k({ ctrl: true, key: "," }), b)).toBe("openSettings");
  expect(matchAction(k({ alt: true, key: "ArrowLeft" }), b)).toBe("focusLeft");
  expect(matchAction(k({ ctrl: true, key: "p" }), b)).toBe("palette");
  expect(matchAction(k({ ctrl: true, key: "c" }), b)).toBeNull();
});

test("invalid binding is ignored with warning", () => {
  const r = loadBindings('{"closePane":"Ctrl+Alt+W","palette":"Ctrl+Banana+","nope":"F2"}');
  expect(r.bindings.closePane).toEqual(parseCombo("Ctrl+Alt+W"));
  expect(r.bindings.palette).toEqual(parseCombo("Ctrl+P"));
  expect(r.warning).toMatch(/palette/);
  expect(r.warning).toMatch(/nope/);
});

test("unparsable keybindings file falls back with warning", () => {
  const r = loadBindings("{oops");
  expect(r.bindings.palette).toEqual(parseCombo("Ctrl+P"));
  expect(r.warning).toMatch(/keybindings\.json/);
});

test("parseCombo", () => {
  expect(parseCombo("Ctrl+Shift+W")).toEqual({ ctrl: true, shift: true, alt: false, key: "w" });
  expect(parseCombo("Alt+Left")).toEqual({ ctrl: false, shift: false, alt: true, key: "arrowleft" });
  expect(parseCombo("Ctrl+,")).toEqual({ ctrl: true, shift: false, alt: false, key: "," });
  expect(parseCombo("Ctrl+")).toBeNull();
  expect(parseCombo("Ctrl+Banana+")).toBeNull();
});

test("find, zoom and even-splits keys", () => {
  const b = loadBindings(null).bindings;
  expect(matchAction(k({ ctrl: true, key: "f" }), b)).toBe("find");
  expect(matchAction(k({ ctrl: true, key: "=" }), b)).toBe("zoomIn");
  expect(matchAction(k({ ctrl: true, key: "-" }), b)).toBe("zoomOut");
  expect(matchAction(k({ ctrl: true, key: "0" }), b)).toBe("zoomReset");
  expect(matchAction(k({ ctrl: true, alt: true, key: "=" }), b)).toBe("evenSplits");
});
