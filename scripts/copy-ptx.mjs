// Builds the ptx helper in release mode and puts it where Tauri's bundler
// expects a sidecar: src-tauri/binaries/ptx-<target triple>[.exe].
import { execSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const triple = execSync("rustc -vV", { encoding: "utf8" })
  .split("\n")
  .find((l) => l.startsWith("host:"))
  .slice("host:".length)
  .trim();
const exe = process.platform === "win32" ? ".exe" : "";

execSync("cargo build -p ptx --release", { stdio: "inherit" });
mkdirSync("src-tauri/binaries", { recursive: true });
const dest = join("src-tauri", "binaries", `ptx-${triple}${exe}`);
copyFileSync(join("target", "release", `ptx${exe}`), dest);
console.log(`ptx copied to ${dest}`);
