// Top-bar mascot avatar (shows what the assistant is doing), the character picker,
// and the Casual / Thinking switch.
import { useEffect, useRef, useState } from "react";
import { MASCOTS, avatarUrl, mascot, onActivity, type MascotState } from "../assistant/mascots";
import type { AiSettings, Mode } from "../tutor/keys";

const STATE_TEXT: Record<MascotState, string> = { default: "ready", idle: "resting", working: "working", listening: "listening" };

export function MascotAvatar({ settings, onPick }: { settings: AiSettings; onPick: () => void }) {
  const m = mascot(settings.mascot);
  const [state, setState] = useState<MascotState>("default");
  useEffect(() => onActivity(setState), []);
  return (
    <button type="button" className={`mascot-avatar is-${state}`} onClick={onPick} aria-label={`${m.name} is ${STATE_TEXT[state]}. Choose your math companion`} title={`${m.name} · ${STATE_TEXT[state]}`}>
      <img src={avatarUrl(m.id, state, 128)} width={44} height={44} alt="" />
    </button>
  );
}

export function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  return (
    <div className="mode-switch" role="radiogroup" aria-label="How hard the tutor thinks">
      {(["casual", "thinking"] as const).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          className={mode === m ? "is-on" : ""}
          onClick={() => onChange(m)}
          title={m === "casual" ? "Casual: quick answers (Muse Spark, Realtime Mini)" : "Thinking: harder math and better drawings (Muse Wonder, Realtime Max)"}
        >
          {m === "casual" ? "Casual" : "Thinking"}
        </button>
      ))}
    </div>
  );
}

export function MascotPicker({ current, onPick, onClose }: { current: string; onPick: (id: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} className="picker mascot-picker" onClose={onClose} aria-label="Choose your math companion">
      <h2>Choose your math companion</h2>
      <p className="picker-sub">Same math, same exact engine. Pick the voice and manner you like working with.</p>
      <div className="mascot-grid">
        {MASCOTS.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`mascot-card${m.id === current ? " is-current" : ""}`}
            aria-pressed={m.id === current}
            onClick={() => {
              onPick(m.id);
              ref.current?.close();
            }}
          >
            <img src={avatarUrl(m.id, "default", 256)} width={104} height={104} alt="" />
            <strong>{m.name}</strong>
            <span className="mascot-animal">{m.animal} · voice: {m.voiceName}</span>
            <span>{m.blurb}</span>
          </button>
        ))}
      </div>
      <button type="button" className="btn" onClick={() => ref.current?.close()}>Close</button>
    </dialog>
  );
}

export { mascot };
