// The "+" menu: new terminal in the current project, or split the focused pane.
import type { ShellKind } from "../model/workspace";
import { icons } from "./icons";
import { showMenu, type MenuItem } from "./menu";

export const SHELL_NAMES: Record<ShellKind, string> = {
  powerShell: "PowerShell",
  gitBash: "Git Bash",
  cmd: "Command Prompt",
};

export interface ShellMenuOptions {
  projectName: string;
  defaultShell: ShellKind;
  canSplit: boolean;
  onPick: (s: ShellKind) => void;
  onSplit: () => void;
  shortcuts: { name: string; description: string }[];
  /** Types the shortcut's name into the focused terminal. */
  onShortcut: (name: string) => void;
  onClose?: () => void;
}

export function shellMenuItems(opts: ShellMenuOptions): MenuItem[] {
  const shellIcon: Record<ShellKind, string> = { powerShell: icons.terminal, gitBash: icons.branch, cmd: icons.prompt };
  const order: ShellKind[] = ["powerShell", "gitBash", "cmd"];
  return [
    ...order.map((s) => ({
      label: SHELL_NAMES[s],
      hint: s === opts.defaultShell ? "default" : undefined,
      icon: shellIcon[s],
      action: () => opts.onPick(s),
    })),
    ...(opts.canSplit ? [{ label: "", divider: true }, { label: "Split this one", icon: icons.split, action: opts.onSplit }] : []),
    ...(opts.shortcuts.length
      ? [
          { label: "", divider: true },
          { label: "Shortcuts", heading: true },
          ...opts.shortcuts.map((sc) => ({ label: sc.name, title: sc.description, action: () => opts.onShortcut(sc.name) })),
        ]
      : []),
  ];
}

export function showShellMenu(anchor: HTMLElement, opts: ShellMenuOptions): void {
  showMenu(anchor, shellMenuItems(opts), { title: `New terminal in ${opts.projectName}`, onClose: opts.onClose });
}
