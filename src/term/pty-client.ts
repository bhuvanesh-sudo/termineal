// Talks to the Rust PTY manager.
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export interface ShellLaunch {
  program: string;
  args: string[];
}

export interface PtyHandle {
  write(s: string): Promise<void>;
  resize(cols: number, rows: number): Promise<void>;
  kill(): Promise<void>;
  onExit(cb: (code: number) => void): void;
}

export interface SpawnOptions {
  id: string;
  cwd: string;
  cols: number;
  rows: number;
  onData: (bytes: Uint8Array) => void;
  /** Gets the handle as soon as the start is under way (see spawnPtyWith). */
  onHandle?: (handle: PtyHandle) => void;
}

interface PtyExit {
  id: string;
  code: number;
}

/**
 * Starts a terminal session. `target` is passed through to `pty_spawn`
 * (e.g. `{ launch }` or `{ shell }`).
 *
 * The handle is handed to `opts.onHandle` before the start finishes, so
 * input typed in the meantime is sent rather than dropped. That includes
 * xterm's automatic reply to the cursor-position request Windows ConPTY
 * sends first: ConPTY shows nothing until it gets that reply.
 */
export async function spawnPtyWith(target: Record<string, unknown>, opts: SpawnOptions): Promise<PtyHandle> {
  const exitCallbacks: ((code: number) => void)[] = [];
  let exitCode: number | null = null;
  let unlisten: UnlistenFn | undefined;
  unlisten = await listen<PtyExit>("pty-exit", (e) => {
    if (e.payload.id !== opts.id) return;
    unlisten?.();
    exitCode = e.payload.code;
    for (const cb of exitCallbacks) cb(e.payload.code);
  });

  const handle: PtyHandle = {
    write: (s) => invoke("pty_write", { id: opts.id, data: s }),
    resize: (cols, rows) => invoke("pty_resize", { id: opts.id, cols, rows }),
    kill: () => invoke("pty_kill", { id: opts.id }),
    onExit: (cb) => {
      // An exit that already happened (a shell that quits at once) still counts.
      if (exitCode !== null) cb(exitCode);
      else exitCallbacks.push(cb);
    },
  };

  const channel = new Channel<ArrayBuffer>();
  channel.onmessage = (buf) => opts.onData(new Uint8Array(buf));

  const spawning = invoke("pty_spawn", { id: opts.id, cwd: opts.cwd, cols: opts.cols, rows: opts.rows, onData: channel, ...target });
  opts.onHandle?.(handle);
  try {
    await spawning;
  } catch (e) {
    unlisten();
    throw e;
  }
  return handle;
}

export function spawnPty(opts: SpawnOptions & { launch: ShellLaunch }): Promise<PtyHandle> {
  return spawnPtyWith({ launch: opts.launch }, opts);
}
