import { expect, test } from "vitest";
import { shouldOpenLink } from "./links";

test("links open on Ctrl+click only, and only web addresses", () => {
  expect(shouldOpenLink({ ctrlKey: true }, "http://localhost:5173/")).toBe(true);
  expect(shouldOpenLink({ ctrlKey: true }, "https://github.com/me/repo")).toBe(true);
  expect(shouldOpenLink({ ctrlKey: false }, "http://localhost:5173/")).toBe(false);
  expect(shouldOpenLink({ ctrlKey: true }, "file:///C:/Windows/System32/cmd.exe")).toBe(false);
  expect(shouldOpenLink({ ctrlKey: true }, "javascript:alert(1)")).toBe(false);
});
