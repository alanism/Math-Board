// An amount you can push. Drag it sideways (mouse, finger or Pencil) and it steps up or down,
// with the picture and the working following; tap or click it to type; the arrow keys step it
// too (Shift for ten steps). A whole drag is one change for undo. Numbers that aren't plain
// ("3/4", "1 1/2") are typed as before.
import { useRef, type InputHTMLAttributes } from "react";
import { nudged, scrubbable, stepsFor, type Scrubbable } from "../model/scrub";

const PX_PER_STEP = 9;
const SLOP = 4; // pixels of movement before a press becomes a drag

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  /** `undoable` is true for the first change of a drag (or a typed or stepped change), false after. */
  onChange: (value: string, undoable: boolean) => void;
};

export function ScrubInput({ value, onChange, className, ...rest }: Props) {
  const drag = useRef<{ id: number; x: number; s: Scrubbable; k: number; moved: boolean; changed: boolean } | null>(null);
  const swallowClick = useRef(false);
  const s = scrubbable(value);

  const end = (el: HTMLInputElement) => {
    const d = drag.current;
    drag.current = null;
    document.documentElement.classList.remove("is-scrubbing");
    if (d && el.hasPointerCapture(d.id)) el.releasePointerCapture(d.id);
    swallowClick.current = !!d?.moved;
  };

  return (
    <input
      {...rest}
      className={[className, s ? "scrub" : ""].filter(Boolean).join(" ")}
      value={value}
      title={s ? "Drag sideways to change it, or tap to type" : rest.title}
      onChange={(e) => onChange(e.target.value, true)}
      onPointerDown={(e) => {
        // Typing in it already: the pointer places the caret as usual.
        if (!s || e.button !== 0 || document.activeElement === e.currentTarget) return;
        e.preventDefault(); // no focus, no text selection: this may be a drag
        drag.current = { id: e.pointerId, x: e.clientX, s, k: 0, moved: false, changed: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x;
        if (!d.moved && Math.abs(dx) < SLOP) return;
        if (!d.moved) {
          document.documentElement.classList.add("is-scrubbing");
          (document.activeElement as HTMLElement | null)?.blur?.(); // so Ctrl+Z after the drag undoes it
        }
        d.moved = true;
        const k = stepsFor(dx, PX_PER_STEP);
        if (k === d.k) return;
        onChange(nudged(d.s, k), !d.changed); // the drag's first change is the one undo goes back past
        d.k = k;
        d.changed = true;
      }}
      onPointerUp={(e) => end(e.currentTarget)}
      onPointerCancel={(e) => end(e.currentTarget)}
      onClick={(e) => {
        if (swallowClick.current) {
          swallowClick.current = false;
          return;
        }
        // A tap that didn't drag: type over the number.
        if (document.activeElement !== e.currentTarget) {
          e.currentTarget.focus();
          e.currentTarget.select();
        }
      }}
      onKeyDown={(e) => {
        rest.onKeyDown?.(e);
        if (!s || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
        e.preventDefault();
        onChange(nudged(s, (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1)), true);
      }}
    />
  );
}
