import { expect, test, vi } from "vitest";
import { shellMenuItems } from "./shell-menu";

const base = { projectName: "leg-rag", defaultShell: "powerShell" as const, canSplit: true, onPick: () => {}, onSplit: () => {} };

test("shortcuts are listed after the shells, under their own heading", () => {
  const onShortcut = vi.fn();
  const items = shellMenuItems({ ...base, shortcuts: [{ name: "venv", description: "Create and activate .venv" }, { name: "save", description: "Add all, commit, push" }], onShortcut });
  const labels = items.map((i) => (i.divider ? "---" : i.heading ? `#${i.label}` : i.label));
  expect(labels).toEqual(["PowerShell", "Git Bash", "Command Prompt", "---", "Split this one", "---", "#Shortcuts", "venv", "save"]);
  items.find((i) => i.label === "save")!.action!();
  expect(onShortcut).toHaveBeenCalledWith("save");
  expect(items.find((i) => i.label === "venv")!.title).toBe("Create and activate .venv");
});

test("no shortcuts, no shortcuts section", () => {
  const items = shellMenuItems({ ...base, canSplit: false, shortcuts: [], onShortcut: () => {} });
  expect(items.map((i) => i.label)).toEqual(["PowerShell", "Git Bash", "Command Prompt"]);
});
