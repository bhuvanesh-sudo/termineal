import { expect, test } from "vitest";
import { FONT_CHOICES, terminalFont } from "./fonts";

const s = (terminalFont: string, fontSize: number, lineSpacing: "compact" | "normal" | "relaxed") => ({ terminalFont, fontSize, lineSpacing });

test("chosen font comes first, JetBrains Mono is the fallback", () => {
  expect(terminalFont(s("Cascadia Code", 14, "normal"), false).fontFamily).toBe('"Cascadia Code", "JetBrains Mono", ui-monospace, monospace');
  expect(terminalFont(s("JetBrains Mono", 13, "normal"), false).fontFamily).toBe('"JetBrains Mono", ui-monospace, monospace');
});

test("odd font names can't break the font list", () => {
  expect(terminalFont(s('My "Font"; x', 13, "normal"), false).fontFamily).toBe('"My Font x", "JetBrains Mono", ui-monospace, monospace');
});

test("small windows use one size smaller", () => {
  expect(terminalFont(s("Consolas", 15, "normal"), false).fontSize).toBe(15);
  expect(terminalFont(s("Consolas", 15, "normal"), true).fontSize).toBe(14);
  expect(terminalFont(s("Consolas", 10, "normal"), true).fontSize).toBe(9);
});

test("line spacing", () => {
  expect(terminalFont(s("Consolas", 13, "compact"), false).lineHeight).toBe(1);
  expect(terminalFont(s("Consolas", 13, "normal"), false).lineHeight).toBe(1.1);
  expect(terminalFont(s("Consolas", 13, "relaxed"), false).lineHeight).toBe(1.25);
});

test("the dropdown offers the built-in and Windows fonts", () => {
  expect(FONT_CHOICES).toEqual(["JetBrains Mono", "Cascadia Code", "Cascadia Mono", "Consolas"]);
});
