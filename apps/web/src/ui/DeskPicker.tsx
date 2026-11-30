// Choose the tabletop the papers lie on. Picking one changes the desk at once.
import { useEffect, useRef } from "react";
import { DESKS, desk, type DeskId } from "../model/desk";

export function DeskButton({ current, onOpen }: { current: DeskId; onOpen: () => void }) {
  return (
    <button type="button" className="btn desk-btn" onClick={onOpen} title={`Desk: ${desk(current).name}`} aria-label={`Desk: ${desk(current).name}. Choose another desk`}>
      <span className={`desk-swatch is-${current}`} aria-hidden="true" />
      Desk
    </button>
  );
}

export function DeskPicker({ current, onPick, onClose }: { current: DeskId; onPick: (id: DeskId) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} className="picker desk-picker" onClose={onClose} aria-label="Choose your desk">
      <h2>Your desk</h2>
      <p className="picker-sub">The table your papers lie on. It's saved on this device.</p>
      <div className="desk-grid" role="radiogroup" aria-label="Desk">
        {DESKS.map((d) => (
          <button
            key={d.id}
            type="button"
            role="radio"
            aria-checked={d.id === current}
            className={`desk-card${d.id === current ? " is-current" : ""}`}
            onClick={() => onPick(d.id)}
          >
            <span className={`desk-swatch is-${d.id}`} aria-hidden="true" />
            <span className="desk-name">{d.name}</span>
            <span className="desk-note">{d.note}</span>
          </button>
        ))}
      </div>
      <button type="button" className="btn" onClick={() => ref.current?.close()}>Done</button>
    </dialog>
  );
}
