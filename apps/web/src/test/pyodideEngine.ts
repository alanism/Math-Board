// Test helper: the shipped wheel in Pyodide (Node), exposed like the app's engine client.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadPyodide } from "pyodide";
import type { EngineRequest, EngineResponse } from "../engine/protocol";

let runner: ((req: string) => EngineResponse) | null = null;

export async function pyEngine(): Promise<(req: EngineRequest | string) => Promise<EngineResponse>> {
  if (!runner) {
    const here = dirname(fileURLToPath(import.meta.url));
    const publicDir = join(here, "../../public");
    const require = createRequire(import.meta.url);
    const py = await loadPyodide({ indexURL: dirname(require.resolve("pyodide/package.json")) + "/" });
    const { wheel } = JSON.parse(readFileSync(join(publicDir, "py/manifest.json"), "utf8"));
    const bytes = readFileSync(join(publicDir, "py", wheel));
    py.unpackArchive(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "wheel");
    const fn = py.pyimport("ucc_math").run;
    runner = (req) => JSON.parse(String(fn(req)));
  }
  const r = runner;
  return async (req) => r(typeof req === "string" ? req : JSON.stringify(req));
}
