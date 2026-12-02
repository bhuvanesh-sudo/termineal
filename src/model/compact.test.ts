import { expect, test } from "vitest";
import { effectiveSplit, isCompact } from "./compact";

test("compact rules", () => {
  expect(isCompact(899)).toBe(true);
  expect(isCompact(900)).toBe(false);
  expect(effectiveSplit("row", 720)).toBe("col");
  expect(effectiveSplit("row", 1200)).toBe("row");
  expect(effectiveSplit("col", 500)).toBe("col");
});
