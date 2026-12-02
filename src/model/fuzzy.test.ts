import { expect, test } from "vitest";
import { fuzzyScore } from "./fuzzy";

test("fuzzy", () => {
  expect(fuzzyScore("ptf", "portfolio-site")).not.toBeNull();
  expect(fuzzyScore("xyz", "portfolio-site")).toBeNull();
  expect(fuzzyScore("ex", "expense-tracker")!).toBeGreaterThan(fuzzyScore("ex", "index-tool")!);
  expect(fuzzyScore("PORT", "portfolio-site")).not.toBeNull();
  expect(fuzzyScore("st", "portfolio-site")!).toBeGreaterThan(fuzzyScore("st", "postgres")!);
  expect(fuzzyScore("", "anything")).toBe(0);
});
