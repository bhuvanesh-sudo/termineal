import { expect, test } from "vitest";
import { pathsForShell } from "./drop";

test("dropped paths are quoted the way each shell expects", () => {
  expect(pathsForShell(["C:\\Projects\\leg-rag\\README.md"], "powerShell")).toBe("C:\\Projects\\leg-rag\\README.md ");
  expect(pathsForShell(["C:\\My Files\\it's.txt"], "powerShell")).toBe("'C:\\My Files\\it''s.txt' ");
  expect(pathsForShell(["C:\\My Files\\a.txt", "C:\\b.txt"], "cmd")).toBe('"C:\\My Files\\a.txt" C:\\b.txt ');
  // Git Bash: forward slashes, single quotes when needed
  expect(pathsForShell(["C:\\Projects\\leg-rag"], "gitBash")).toBe("/c/Projects/leg-rag ");
  expect(pathsForShell(["D:\\My Files\\it's.txt"], "gitBash")).toBe("'/d/My Files/it'\\''s.txt' ");
});
