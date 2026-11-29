import { describe, expect, it } from "vitest";
import {
  EMPTY_SKETCH,
  addStroke,
  bbox,
  closestOnStroke,
  decimate,
  eraseStroke,
  fitView,
  hitStroke,
  moveStroke,
  outline,
  pathData,
  reconcile,
  sanitizeSketch,
  toWorld,
  upsertLabel,
  zoomAt,
  type Stroke,
} from "./sketch";
import { exportBoard, parseImport } from "./store";
import { FRAMES, fromFrame } from "./templates";

const line = (id: string, x0: number, y0: number, x1: number, y1: number): Stroke => ({
  id, tool: "line", color: "ink", width: 2, points: [x0, y0, x1, y1],
});

describe("geometry", () => {
  it("finds the closest point on a mark", () => {
    const c = closestOnStroke(line("a", 0, 0, 100, 0), 40, 10);
    expect(c).toMatchObject({ x: 40, y: 0, d: 10 });
  });

  it("hits the topmost mark within tolerance and misses far ones", () => {
    const sk = [line("a", 0, 0, 100, 0), line("b", 0, 5, 100, 5)];
    expect(hitStroke(sk, 50, 4, 3)?.id).toBe("b");
    expect(hitStroke(sk, 50, 40, 3)).toBeUndefined();
  });

  it("rectangles and circles are hit on their outline", () => {
    const rect: Stroke = { id: "r", tool: "rect", color: "ink", width: 2, points: [0, 0, 100, 50] };
    expect(outline(rect)).toEqual([0, 0, 100, 0, 100, 50, 0, 50, 0, 0]);
    expect(hitStroke([rect], 100, 25, 2)?.id).toBe("r");
    expect(hitStroke([rect], 50, 25, 2)).toBeUndefined();
    const circle: Stroke = { id: "c", tool: "circle", color: "ink", width: 2, points: [0, 0, 30, 40] };
    expect(hitStroke([circle], 50, 0, 2)?.id).toBe("c");
  });

  it("decimates dense ink but keeps the ends", () => {
    const pts = [0, 0, 0.1, 0, 0.2, 0, 5, 0, 5.1, 0, 10, 0];
    expect(decimate(pts, 1)).toEqual([0, 0, 5, 0, 10, 0]);
  });

  it("draws smooth path data", () => {
    const d = pathData({ id: "p", tool: "pen", color: "ink", width: 2, points: [0, 0, 10, 10, 20, 0, 30, 10] });
    expect(d.startsWith("M0 0 Q")).toBe(true);
    expect(pathData(line("l", 0, 0, 5, 5))).toBe("M0 0 L5 5");
  });

  it("zooms around the pointer", () => {
    const v = zoomAt({ x: 0, y: 0, s: 1 }, 100, 100, 2);
    expect(toWorld(v, 100, 100)).toEqual({ x: 100, y: 100 });
    expect(v.s).toBe(2);
  });

  it("fits the work in view", () => {
    const sk = addStroke(EMPTY_SKETCH, line("a", 100, 100, 300, 200));
    const v = fitView(sk, 400, 300, 0);
    const b = bbox(sk)!;
    expect(b.x0 * v.s + v.x).toBeGreaterThanOrEqual(0);
    expect(b.x1 * v.s + v.x).toBeLessThanOrEqual(400.0001);
  });
});

describe("labels follow their marks", () => {
  const base = upsertLabel(addStroke(EMPTY_SKETCH, line("a", 0, 0, 100, 0)), { id: "L", x: 50, y: -20, ref: "flour", anchor: "a" });

  it("moving a mark moves its anchored label", () => {
    const moved = moveStroke(base, "a", 10, 5);
    expect(moved.strokes[0].points).toEqual([10, 5, 110, 5]);
    expect(moved.labels[0]).toMatchObject({ x: 60, y: -15 });
  });

  it("erasing a mark removes its labels", () => {
    expect(eraseStroke(base, "a")).toEqual(EMPTY_SKETCH);
  });

  it("a label for a deleted known becomes plain text", () => {
    const r = reconcile(base, ["serves"]);
    expect(r.labels[0].ref).toBeUndefined();
    expect(reconcile(base, ["flour"])).toBe(base);
  });
});

describe("drawings in files", () => {
  it("round-trips through export and import", () => {
    const p = { ...fromFrame(FRAMES[0]), sketch: upsertLabel(addStroke(EMPTY_SKETCH, line("a", 0, 0, 10, 0)), { id: "L", x: 1, y: 2, ref: "flour", anchor: "a" }) };
    const [back] = parseImport(JSON.stringify(exportBoard([p])));
    expect(back.sketch).toEqual(p.sketch);
  });

  it("drops malformed marks from an untrusted file", () => {
    const s = sanitizeSketch({
      strokes: [
        { id: "ok", tool: "pen", color: "ink", width: 2, points: [0, 0, 1, 1] },
        { id: "bad-tool", tool: "script", color: "ink", width: 2, points: [0, 0] },
        { id: "nan", tool: "pen", color: "ink", width: 2, points: [0, "x"] },
        { id: "odd", tool: "pen", color: "ink", width: 2, points: [0, 0, 1] },
      ],
      labels: [{ id: "L", x: 0, y: 0, text: "hi" }, { id: "bad", x: "0", y: 0 }],
    });
    expect(s.strokes.map((x) => x.id)).toEqual(["ok"]);
    expect(s.labels.map((x) => x.id)).toEqual(["L"]);
  });
});
