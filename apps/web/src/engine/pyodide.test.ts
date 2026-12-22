// The exact wheel the app ships, run inside Pyodide (in Node), must give the same answers as CPython.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { loadPyodide, type PyodideInterface } from "pyodide";
import { toRequest } from "../model/plan";
import { FRAMES, fromFrame } from "../model/templates";
import { isPartial, type EngineResponse } from "./protocol";

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, "../../public");
const golden = JSON.parse(
  readFileSync(join(here, "../../../../packages/ucc-math/tests/fixtures/golden.json"), "utf8"),
) as { name: string; request: unknown; answer: Record<string, string>; shape: string; math?: string[] }[];

let run: (req: string) => EngineResponse;

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const indexURL = dirname(require.resolve("pyodide/package.json")) + "/";
  const py: PyodideInterface = await loadPyodide({ indexURL });
  const { wheel } = JSON.parse(readFileSync(join(publicDir, "py/manifest.json"), "utf8"));
  const bytes = readFileSync(join(publicDir, "py", wheel));
  py.unpackArchive(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "wheel");
  const fn = py.pyimport("ucc_math").run;
  run = (req) => JSON.parse(String(fn(req)));
}, 120_000);

describe("ucc-math in Pyodide", () => {
  for (const c of golden) {
    it(c.name, () => {
      const out = run(JSON.stringify(c.request));
      expect(out.ok).toBe(true);
      if (!out.ok) return;
      for (const [k, v] of Object.entries(c.answer)) expect((out.answer as unknown as Record<string, string>)[k]).toBe(v);
      expect(out.shape).toBe(c.shape);
      if (c.math) expect(out.steps.at(-1)!.math).toEqual(c.math);
    });
  }

  it("every starter frame calculates", () => {
    for (const f of FRAMES) {
      const out = run(JSON.stringify(toRequest(fromFrame(f))));
      expect(out.ok, `${f.id}: ${out.ok ? "" : out.error}`).toBe(true);
    }
  });

  it("starter answers are the ones a careful person gets", () => {
    const answer = (id: string) => {
      const out = run(JSON.stringify(toRequest(fromFrame(FRAMES.find((f) => f.id === id)!))));
      return out.ok ? out.answer.display : out.error;
    };
    expect(answer("recipe")).toBe("450 g");
    expect(answer("growth")).toBe("25%");
    expect(answer("paint")).toBe("7 cans");
    expect(answer("fit")).toBe("90 cm");
    expect(answer("per-one")).toBe("$7.50");
    expect(answer("buffer")).toBe("21 packs");
    expect(answer("floor")).toBe("5 boxes");
    expect(answer("l-floor")).toBe("10 boxes");
    expect(answer("budget")).toBe("$1,450");
    expect(answer("cost-per-use")).toBe("$1.50");
    expect(answer("bulk")).toBe("$0.05");
    expect(answer("per-person")).toBe("$200");
    expect(answer("margin")).toBe("40%");
    expect(answer("ad-compare")).toBe("$2.50");
    expect(answer("reading")).toBe("15");
  });

  it("a blank holds up only the steps that need it", () => {
    const paint = fromFrame(FRAMES.find((f) => f.id === "paint")!);
    const blank = { ...paint, knowns: paint.knowns.map((k) => (k.id === "can" ? { ...k, value: "" } : k)) };
    const out = run(JSON.stringify(toRequest(blank)));
    expect(isPartial(out)).toBe(true);
    if (!isPartial(out)) return;
    expect(out.steps.map((s) => s.id)).toEqual(["walls", "paintable", "cover"]);
    expect(out.waiting.map((w) => [w.id, w.needs])).toEqual([["answer", ["can"]]]);
    expect(out.needs.map((n) => [n.id, n.problem])).toEqual([["can", null]]);
  });

  it("rejects what it cannot do, with a reason", () => {
    const out = run('{"v":1,"steps":[{"op":"__import__","inputs":{}}]}');
    expect(out.ok).toBe(false);
  });
});
