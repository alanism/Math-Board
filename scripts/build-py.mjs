// Builds the ucc-math wheel and stages it, with a self-hosted Pyodide runtime,
// into apps/web/public so the app never needs a CDN or network for math.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = join(root, "packages/ucc-math");
const publicDir = join(root, "apps/web/public");

// 1. Wheel
const dist = join(pkg, "dist");
rmSync(dist, { recursive: true, force: true });
execFileSync("uv", ["build", "--wheel", "--out-dir", dist], { cwd: pkg, stdio: ["ignore", "ignore", "inherit"] });
const wheel = readdirSync(dist).find((f) => f.endsWith("-py3-none-any.whl"));
if (!wheel) throw new Error("No pure-Python wheel was built");
const pyOut = join(publicDir, "py");
rmSync(pyOut, { recursive: true, force: true });
mkdirSync(pyOut, { recursive: true });
copyFileSync(join(dist, wheel), join(pyOut, wheel));
const bytes = readFileSync(join(pyOut, wheel));
const sha256 = createHash("sha256").update(bytes).digest("hex");
writeFileSync(join(pyOut, "manifest.json"), JSON.stringify({ wheel, sha256 }, null, 1) + "\n");

// 2. Pyodide runtime, pinned by package.json
const require = createRequire(join(root, "apps/web/package.json"));
const pyodideDir = dirname(require.resolve("pyodide/package.json"));
const { version } = JSON.parse(readFileSync(join(pyodideDir, "package.json"), "utf8"));
const runtimeOut = join(publicDir, "pyodide");
rmSync(runtimeOut, { recursive: true, force: true });
mkdirSync(runtimeOut, { recursive: true });
for (const f of ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]) {
  copyFileSync(join(pyodideDir, f), join(runtimeOut, f));
}
console.log(`staged ${wheel} (sha256 ${sha256.slice(0, 12)}…) and Pyodide ${version}`);
