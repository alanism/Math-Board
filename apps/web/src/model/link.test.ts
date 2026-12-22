import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { pyEngine } from "../test/pyodideEngine";
import { isBoardLink, readBoardLink } from "./link";
import { toRequest } from "./plan";

const fixture = join(dirname(fileURLToPath(import.meta.url)), "../../../../packages/ucc-math/tests/fixtures/board_link.json");
const shared = JSON.parse(readFileSync(fixture, "utf8")) as { plan: { title: string; issue: string }; link: string };
const hash = new URL(shared.link).hash;

const pack = (data: unknown) => `#board=${deflateSync(typeof data === "string" ? data : JSON.stringify(data)).toString("base64url")}`;
const problem = { id: "mine", title: "t", issue: "i", want: "w", knowns: [{ id: "a", label: "a", value: "2", unit: "" }], steps: [{ id: "s", op: "times", label: "s", inputs: { count: "a", each: "a" } }], rev: 4 };
const file = (...problems: unknown[]) => ({ app: "math-board", version: 1, exportedAt: "", problems });

describe("a board in the address", () => {
  it("made by the connector, opens and works out the same", async () => {
    const [p] = await readBoardLink(hash);
    expect([p.title, p.issue]).toEqual([shared.plan.title, shared.plan.issue]);
    const out = await (await pyEngine())(toRequest(p));
    expect(out.ok && out.answer.display).toBe("5 cans");
  }, 120_000);

  it("is always a new problem, so a link can't replace one", async () => {
    const [a] = await readBoardLink(pack(file(problem)));
    const [b] = await readBoardLink(pack(file(problem)));
    expect(a.id).not.toBe("mine");
    expect(a.id).not.toBe(b.id);
  });

  it("brings only the words, numbers and plan", async () => {
    const extras = { revealed: true, yourAnswer: "9", notes: [{ id: "n", text: "hello" }], fromTest: { id: "x" }, attachments: [{ id: "f", kind: "text", name: "n", data: "d" }], result: { rev: 4 } };
    const [p] = await readBoardLink(pack(file({ ...problem, ...extras })));
    for (const key of Object.keys(extras)) expect(p).not.toHaveProperty(key);
  });

  it("with a character lost or changed in copying is refused, not read as other numbers", async () => {
    const at = Math.floor(hash.length / 2);
    const other = hash[at] === "A" ? "B" : "A";
    for (const bad of [hash.slice(0, -6), hash.slice(0, at) + hash.slice(at + 1), hash.slice(0, at) + other + hash.slice(at + 1), "#board=", "#board=%%%"]) {
      await expect(readBoardLink(bad), bad.slice(-12)).rejects.toThrow(/damaged/);
    }
  });

  it("that is something else, or too big, is refused", async () => {
    await expect(readBoardLink(pack({ hello: 1 }))).rejects.toThrow(/isn't a Math Board export/);
    await expect(readBoardLink(pack(file()))).rejects.toThrow(/no problem/);
    await expect(readBoardLink(pack(" ".repeat(5_000_000)))).rejects.toThrow(/damaged/);
    await expect(readBoardLink("#board=" + "A".repeat(60_001))).rejects.toThrow(/too long/);
  });

  it("with a broken step is refused, so it can't stop the board from opening", async () => {
    for (const step of [null, { id: "s", op: "add" }, { id: "s", op: "add", inputs: { parts: [null] } }, { id: 1, op: "add", inputs: {} }]) {
      await expect(readBoardLink(pack(file({ ...problem, steps: [step] })))).rejects.toThrow(/incomplete/);
    }
  });

  it("is told apart from other addresses", () => {
    expect(isBoardLink(hash)).toBe(true);
    expect(isBoardLink("#other")).toBe(false);
  });
});
