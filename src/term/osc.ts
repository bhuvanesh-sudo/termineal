// Escape sequences the shells send to the app.

/** OSC 9;9 (current folder, Windows Terminal style). `data` is what follows "OSC 9;". */
export function parseOsc9(data: string): string | null {
  if (!data.startsWith("9;")) return null;
  let path = data.slice(2);
  if (path.length >= 2 && path.startsWith('"') && path.endsWith('"')) path = path.slice(1, -1);
  return path || null;
}

export type AppCommand = { cmd: "open-tab"; arg: string };

/** OSC 7700 (the app's own commands, sent by ptx). */
export function parseAppCommand(data: string): AppCommand | null {
  const i = data.indexOf(";");
  if (i < 0) return null;
  const cmd = data.slice(0, i);
  const arg = data.slice(i + 1);
  if (cmd === "open-tab" && arg) return { cmd, arg };
  return null;
}
