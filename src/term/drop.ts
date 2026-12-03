// Files dropped on a terminal are typed in as paths, quoted for that shell.
import type { ShellKind } from "../model/workspace";

const needsQuotes = (p: string) => /[\s'"&()$;`]/.test(p);

function forPowerShell(p: string): string {
  return needsQuotes(p) ? `'${p.replace(/'/g, "''")}'` : p;
}

function forCmd(p: string): string {
  return needsQuotes(p) ? `"${p}"` : p;
}

/** C:\a\b → /c/a/b, the form Git Bash uses. */
function forGitBash(p: string): string {
  const unix = p.replace(/^([A-Za-z]):\\/, (_, d: string) => `/${d.toLowerCase()}/`).replace(/\\/g, "/");
  return needsQuotes(unix) ? `'${unix.replace(/'/g, "'\\''")}'` : unix;
}

/** All paths, space-separated, with a trailing space so typing can continue. */
export function pathsForShell(paths: string[], shell: ShellKind): string {
  const q = shell === "powerShell" ? forPowerShell : shell === "cmd" ? forCmd : forGitBash;
  return paths.map(q).join(" ") + " ";
}
