// Builds the Math Board launcher: one standalone program per platform, with the built app inside.
// People who run it need nothing else installed: no Node, no Python, no Deno.
//
//   node scripts/build-launcher.mjs          this computer's platform
//   node scripts/build-launcher.mjs --all    Windows (x64), macOS (Apple silicon, Intel) and Linux (x64, arm64)
//
// The first build for a platform makes Deno fetch that platform's runtime from Deno's own servers.
import { execFileSync, execSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "release");
const all = process.argv.includes("--all");

const TARGETS = {
  "linux-x64": "x86_64-unknown-linux-gnu",
  "linux-arm64": "aarch64-unknown-linux-gnu",
  "macos-arm64": "aarch64-apple-darwin",
  "macos-x64": "x86_64-apple-darwin",
  "windows-x64": "x86_64-pc-windows-msvc",
};
const os = { darwin: "macos", win32: "windows" }[process.platform] ?? process.platform;
// Windows on Arm runs x64 programs, so one Windows build covers both.
const host = `${os}-${process.arch === "arm64" && os !== "windows" ? "arm64" : "x64"}`;
const chosen = all ? Object.keys(TARGETS) : [host];
if (!chosen.every((t) => t in TARGETS)) throw new Error(`No launcher target for ${host}`);

if (!existsSync(join(root, "apps/web/dist/index.html"))) {
  execSync("npm run build", { cwd: root, stdio: "inherit" }); // through the shell: npm is a script on Windows
}
mkdirSync(out, { recursive: true });

const PERMS = ["--allow-net", "--allow-read", "--allow-write", "--allow-env", "--allow-sys=hostname,networkInterfaces"];
// Only the commands each platform has: its browser opener, and on a Mac the Bonjour name.
const RUN = { linux: "--allow-run=xdg-open", macos: "--allow-run=open,scutil", windows: "--allow-run=explorer" };
for (const name of chosen) {
  const windows = name.startsWith("windows");
  // On Windows the program itself is what people double-click.
  const file = join(out, windows ? "Math Board.exe" : `math-board-${name}`);
  execFileSync(
    "deno",
    ["compile", ...PERMS, RUN[name.split("-")[0]], "--no-check", "--include", "apps/web/dist", "--config", "apps/launcher/deno.json", "--target", TARGETS[name], "--output", file, "apps/launcher/main.ts"],
    { cwd: root, stdio: "inherit" },
  );
  console.log(`built ${file} (${(statSync(file).size / 1e6).toFixed(0)} MB)`);
}
for (const f of ["Math Board.command", "install-linux.sh", "README.txt"]) {
  copyFileSync(join(root, "apps/launcher/start", f), join(out, f));
}
chmodSync(join(out, "Math Board.command"), 0o755);
chmodSync(join(out, "install-linux.sh"), 0o755);
copyFileSync(join(root, "apps/web/public/icon.svg"), join(out, "math-board.svg"));
