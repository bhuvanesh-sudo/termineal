import { beforeEach, expect, test, vi } from "vitest";

const calls: { cmd: string; args: Record<string, unknown> }[] = [];
let resolveSpawn: () => void = () => {};
let exitHandler: ((e: { payload: { id: string; code: number } }) => void) | null = null;

vi.mock("@tauri-apps/api/core", () => ({
  Channel: class {
    onmessage: (b: ArrayBuffer) => void = () => {};
  },
  invoke: (cmd: string, args: Record<string, unknown>) => {
    calls.push({ cmd, args });
    return cmd === "pty_spawn" ? new Promise<void>((r) => (resolveSpawn = r)) : Promise.resolve();
  },
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (_: string, h: typeof exitHandler) => {
    exitHandler = h;
    return () => {};
  },
}));

import { spawnPtyWith, type PtyHandle } from "./pty-client";

beforeEach(() => {
  calls.length = 0;
  exitHandler = null;
});

const opts = (onHandle: (h: PtyHandle) => void) => ({ id: "p1", cwd: "C:\\P", cols: 80, rows: 24, onData: () => {}, onHandle });

test("input typed while the shell is starting is sent, not dropped", async () => {
  let early: PtyHandle | undefined;
  const done = spawnPtyWith({ shell: "powerShell" }, opts((h) => (early = h)));
  await vi.waitFor(() => expect(early).toBeDefined());
  // e.g. xterm's automatic reply to ConPTY's cursor-position request
  await early!.write("\x1b[1;1R");
  expect(calls.map((c) => c.cmd)).toEqual(["pty_spawn", "pty_write"]);
  resolveSpawn();
  expect(await done).toBe(early);
});

test("an exit that happens before onExit is registered still reaches it", async () => {
  const done = spawnPtyWith({ shell: "cmd" }, opts(() => {}));
  await vi.waitFor(() => expect(exitHandler).not.toBeNull());
  exitHandler!({ payload: { id: "p1", code: 3 } });
  resolveSpawn();
  const h = await done;
  const got = await new Promise<number>((r) => h.onExit(r));
  expect(got).toBe(3);
});
