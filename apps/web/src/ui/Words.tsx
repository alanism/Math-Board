// The problem in the user's own words, with the words behind a number marked in place: pick a
// known (hover it, tab to it, or a number in the working) and the words that gave it light up.
// Words whose number is being tried differently are underlined. The marks are drawn on a layer
// that lies exactly over the text box, so the words stay editable as ever.
import { useLayoutEffect, useRef } from "react";

export interface Mark {
  start: number;
  end: number;
  kind: "focus" | "trial";
}

export function Words({ value, marks, onChange }: { value: string; marks: Mark[]; onChange: (value: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const sync = () => {
    if (box.current && layer.current) layer.current.scrollTop = box.current.scrollTop;
  };
  useLayoutEffect(sync);
  // Words pointed at that are scrolled out of the box come into view.
  const focus = marks.find((m) => m.kind === "focus");
  useLayoutEffect(() => {
    const el = layer.current?.querySelector<HTMLElement>("mark.is-focus");
    const t = box.current;
    if (!el || !t) return;
    if (el.offsetTop < t.scrollTop || el.offsetTop + el.offsetHeight > t.scrollTop + t.clientHeight) {
      t.scrollTop = Math.max(0, el.offsetTop - t.clientHeight / 3);
      sync();
    }
  }, [focus?.start, focus?.end]);

  const cuts = [...new Set([0, value.length, ...marks.flatMap((m) => [m.start, m.end])])].filter((x) => x >= 0 && x <= value.length).sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const [a, z] = [cuts[i], cuts[i + 1]];
    const kinds = [...new Set(marks.filter((m) => m.start <= a && m.end >= z).map((m) => m.kind))];
    const text = value.slice(a, z);
    parts.push(kinds.length ? <mark key={a} className={kinds.map((k) => `is-${k}`).join(" ")}>{text}</mark> : text);
  }

  return (
    <div className="words">
      <textarea
        ref={box}
        className="issue"
        aria-label="What's going on, in your own words"
        placeholder="What's going on? What do you know, and where do you want to get to?"
        value={value}
        rows={4}
        onChange={(e) => onChange(e.target.value)}
        onScroll={sync}
      />
      <div ref={layer} className="words-marks" aria-hidden="true">
        {parts}
        {"​"}
      </div>
    </div>
  );
}
