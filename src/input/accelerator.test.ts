import { expect, test } from "vitest";
import { acceleratorFrom, prettyAccelerator } from "./accelerator";

const k = (code: string, mods: Partial<{ ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }> = {}) => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

test("builds an accelerator from the physical key and modifiers", () => {
  expect(acceleratorFrom(k("Backquote", { ctrlKey: true }))).toBe("Ctrl+Backquote");
  expect(acceleratorFrom(k("KeyT", { ctrlKey: true, altKey: true, shiftKey: true }))).toBe("Ctrl+Alt+Shift+KeyT");
  expect(acceleratorFrom(k("Space", { metaKey: true }))).toBe("Super+Space");
});

test("F-keys work alone; other keys need a modifier", () => {
  expect(acceleratorFrom(k("F12"))).toBe("F12");
  expect(acceleratorFrom(k("KeyA"))).toBeNull();
  expect(acceleratorFrom(k("Space"))).toBeNull();
});

test("a modifier on its own is not a hotkey yet", () => {
  expect(acceleratorFrom(k("ControlLeft", { ctrlKey: true }))).toBeNull();
  expect(acceleratorFrom(k("AltRight", { altKey: true }))).toBeNull();
  expect(acceleratorFrom(k("ShiftLeft", { shiftKey: true, ctrlKey: true }))).toBeNull();
});

test("shown in a readable form", () => {
  expect(prettyAccelerator("Ctrl+Alt+KeyT")).toBe("Ctrl + Alt + T");
  expect(prettyAccelerator("Ctrl+Backquote")).toBe("Ctrl + `");
  expect(prettyAccelerator("Super+Digit1")).toBe("Win + 1");
  expect(prettyAccelerator("")).toBe("Not set");
});
