// The "+" menu: new terminal in the current project, or split the focused pane.
import type { ShellKind } from "../model/workspace";
import { icons } from "./icons";
import { showMenu } from "./menu";

export const SHELL_NAMES: Record<ShellKind, string> = {
  powerShell: "PowerShell",
  gitBash: "Git Bash",
  cmd: "Command Prompt",
};

export function showShellMenu(
  anchor: HTMLElement,
  opts: { projectName: string; defaultShell: ShellKind; canSplit: boolean; onPick: (s: ShellKind) => void; onSplit: () => void; onClose?: () => void },
): void {
  const shellIcon: Record<ShellKind, string> = { powerShell: icons.terminal, gitBash: icons.branch, cmd: icons.prompt };
  const order: ShellKind[] = ["powerShell", "gitBash", "cmd"];
  showMenu(
    anchor,
    [
      ...order.map((s) => ({
        label: SHELL_NAMES[s],
        hint: s === opts.defaultShell ? "default" : undefined,
        icon: shellIcon[s],
        action: () => opts.onPick(s),
      })),
      ...(opts.canSplit ? [{ label: "", divider: true }, { label: "Split this one", icon: icons.split, action: opts.onSplit }] : []),
    ],
    { title: `New terminal in ${opts.projectName}`, onClose: opts.onClose },
  );
}
