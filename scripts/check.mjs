// Everything to check before a change is merged, on your own machine. No outside service is involved.
// Run: npm run check
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const run = (command) => spawnSync(command, { cwd: root, stdio: "inherit", shell: true }).status === 0;
const step = (name, ok) => {
  if (ok) return;
  console.error(`\nFailed: ${name}`);
  process.exit(1);
};

step("tests (engine, types, web)", run("npm test"));
const deno = spawnSync("deno --version", { shell: true, stdio: "ignore" }).status === 0;
if (deno) step("launcher tests", run("npm run test:launcher"));
step("build", run("npm run build"));
step("the built page carries the Content Security Policy", readFileSync(join(root, "apps/web/dist/index.html"), "utf8").includes('http-equiv="Content-Security-Policy"'));
console.log(deno ? "\nEverything passed." : "\nEverything that ran passed. The launcher tests were skipped: they need Deno (https://deno.com).");
