import { describe, expect, it } from "vitest";
import { DESKS, applyCachedDesk, applyDesk, desk, isDesk } from "./desk";
import { playOnce, resetPlayed } from "../ui/motion";

function fakeDoc() {
  const meta = { content: "#a8c8bb", setAttribute(_: string, v: string) { this.content = v; } };
  return { meta, doc: { documentElement: { dataset: {} as Record<string, string> }, querySelector: () => meta } as unknown as Document };
}

describe("desk", () => {
  it("offers the cutting mat first, then the two grid papers, bamboo, concrete and gloss white", () => {
    expect(DESKS.map((d) => d.id)).toEqual(["mat", "blueprint", "grid", "bamboo", "concrete", "gloss"]);
    expect(desk("nonsense").id).toBe("mat");
    expect(isDesk("gloss")).toBe(true);
    expect(isDesk("wood")).toBe(false);
  });

  it("puts the desk on the page and colours the title bar to match", () => {
    const { doc, meta } = fakeDoc();
    applyDesk("concrete", doc);
    expect(doc.documentElement.dataset.desk).toBe("concrete");
    expect(meta.content).toBe(desk("concrete").theme);
  });

  it("works without browser storage (private windows)", () => {
    const { doc } = fakeDoc();
    expect(() => applyDesk("gloss", doc)).not.toThrow();
    expect(() => applyCachedDesk(doc)).not.toThrow();
    expect(doc.documentElement.dataset.desk).toBe("gloss");
  });
});

describe("playOnce", () => {
  const el = () => {
    const classes = new Set<string>();
    return { classes, classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) }, getBoundingClientRect: () => ({}) } as unknown as HTMLElement & { classes: Set<string> };
  };

  it("plays an entrance the first time its key is seen, never again for that key", () => {
    resetPlayed();
    const a = el();
    let prepared = 0;
    playOnce("p1:working", () => prepared++)(a);
    expect(a.classes.has("play")).toBe(true);
    const b = el(); // the same list re-rendered after an edit
    playOnce("p1:working", () => prepared++)(b);
    expect(b.classes.has("play")).toBe(false);
    expect(prepared).toBe(1);
    playOnce("p1:picture:1", () => prepared++)(b); // stepping to another picture plays again
    expect(b.classes.has("play")).toBe(true);
  });

  it("ignores React's detach call", () => {
    expect(() => playOnce("x")(null)).not.toThrow();
  });
});
