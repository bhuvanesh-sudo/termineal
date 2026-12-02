import { expect, test } from "vitest";
import { parseAppCommand, parseOsc9 } from "./osc";

test("parses cwd with spaces", () => {
  expect(parseOsc9('9;"C:\\Users\\Bhavya S\\My Projects\\chat-app"')).toBe("C:\\Users\\Bhavya S\\My Projects\\chat-app");
  expect(parseOsc9("9;C:\\P\\x")).toBe("C:\\P\\x");
  expect(parseOsc9("4;notify")).toBeNull();
  expect(parseOsc9("just a notification")).toBeNull();
});

test("app command", () => {
  expect(parseAppCommand("open-tab;C:\\P\\x")).toEqual({ cmd: "open-tab", arg: "C:\\P\\x" });
  expect(parseAppCommand("open-tab;C:\\P\\a;b")).toEqual({ cmd: "open-tab", arg: "C:\\P\\a;b" });
  expect(parseAppCommand("unknown;x")).toBeNull();
});
