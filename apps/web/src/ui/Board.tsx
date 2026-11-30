// The four cards of one problem:
// Domain (the issue), Concept (knowns and the unknown), Representation (the picture), Reasoning (the working).
import { useState, type CSSProperties, type ReactNode } from "react";
import type { StepOut } from "../engine/protocol";
import { sameNumber, stateOf } from "../model/plan";
import { FRAMES } from "../model/templates";
import type { Known, Problem } from "../model/types";
import { EMPTY_SKETCH, reconcile, type Sketch } from "../model/sketch";
import { Picture } from "./Picture";
import { Attachments, type OnAttach } from "./Attachments";
import type { AutoStart } from "./TutorPanel";
import { markDrawOn, playOnce } from "./motion";
import { SketchPad } from "./SketchPad";
import { TutorPanel } from "./TutorPanel";
import type { AiSettings } from "../tutor/keys";
import { cheerUrl, hopUrl, mascot } from "../assistant/mascots";

type Lane = "domain" | "concept" | "representation" | "reasoning";

const LANE: Record<Lane, { tag: string; name: string; color: string }> = {
  domain: { tag: "Domain", name: "The issue", color: "var(--ll-sticky-yellow)" },
  concept: { tag: "Concept", name: "What we know, what we want", color: "var(--ll-sticky-blue)" },
  representation: { tag: "Representation", name: "The picture", color: "var(--ll-sticky-green)" },
  reasoning: { tag: "Reasoning", name: "Working it out", color: "var(--ll-sticky-pink)" },
};

function Card({ lane, children, aside, wide }: { lane: Lane; children: ReactNode; aside?: ReactNode; wide?: boolean }) {
  const l = LANE[lane];
  return (
    <section className={`sheet${wide ? " sheet-wide" : ""}`} aria-label={l.name}>
      <header className="sheet-head">
        <span className="lane-tag" style={{ background: l.color }}>{l.tag}</span>
        <h2 className="sheet-title">{l.name}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

export interface BoardProps {
  problem: Problem;
  onEdit: (change: Partial<Problem>) => void; // input changes: bumps revision
  onView: (change: Partial<Problem>) => void; // view changes: no recalculation
  onSketch: (sketch: Sketch) => void; // drawing changes: undoable, no recalculation
  onKeep: (change: Partial<Problem>) => void; // kept notes: undoable, no recalculation
  settings: AiSettings;
  onOpenKeys: () => void;
  onAttach: OnAttach; // photos and files: their own undoable changes, no recalculation
  autoStart?: AutoStart | null; // just started from New problem: read, then talk or set it up
  onAutoStartDone?: () => void;
}

export function Board({ problem: p, onEdit, onView, onSketch, onKeep, settings, onOpenKeys, onAttach, autoStart, onAutoStartDone }: BoardProps) {
  const st = stateOf(p);
  const data = st.state === "verified" ? st.data : undefined;
  const [focusRef, setFocusRef] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState<number | null>(null);
  const [symbols, setSymbols] = useState(false);
  const [fitKey, setFitKey] = useState(0);
  const frame = FRAMES.find((f) => f.id === p.kindId);
  const steps = data?.steps ?? [];
  const shownStep: StepOut | undefined = steps[stepIndex ?? steps.length - 1] ?? steps[steps.length - 1];
  const multi = p.steps.length > 1;
  const reveal = !!p.revealed;

  // Typing over an assumed value makes it yours: the "assumed" tag goes.
  const setKnown = (id: string, field: keyof Known, value: string) =>
    onEdit({ knowns: p.knowns.map((k) => (k.id === id ? { ...k, [field]: value, ...(field === "value" ? { assumed: undefined } : {}) } : k)) });

  const verdict = p.yourAnswer && data ? sameNumber(p.yourAnswer, data.answer.value) : null;

  return (
    <div className="board">
      <Card lane="domain">
        <Attachments problem={p} settings={settings} onAttach={onAttach}>
          <input
            className="title-input"
            aria-label="Problem title"
            value={p.title}
            onChange={(e) => onView({ title: e.target.value })}
          />
          <textarea
            className="issue"
            aria-label="What's going on, in your own words"
            placeholder="What's going on? What do you know, and where do you want to get to?"
            value={p.issue}
            rows={4}
            onChange={(e) => onView({ issue: e.target.value })}
          />
        </Attachments>
        {frame && (
          <p className="frame-note">
            <strong>{/[.?!]$/.test(frame.name) ? frame.name : `${frame.name}.`}</strong> {frame.question}
          </p>
        )}
      </Card>

      <Card
        lane="concept"
        aside={
          <span className="shape-badge" title={data?.kind}>
            {multi ? `Multi-step · ${p.steps.length} steps` : "One step"}
          </span>
        }
      >
        <table className="knowns">
          <thead>
            <tr>
              <th>Known</th>
              <th>Amount</th>
              <th>Unit</th>
            </tr>
          </thead>
          <tbody>
            {p.knowns.map((k) => (
              <tr key={k.id} className={[focusRef === k.id ? "is-focus" : "", k.assumed ? "is-assumed" : ""].join(" ").trim() || undefined}>
                <td>
                  <input aria-label={`Name of ${k.label}`} value={k.label} onChange={(e) => setKnown(k.id, "label", e.target.value)} />
                  {k.assumed && <small className="assumed-tag" title={`${mascot(settings.mascot).name}'s best guess. Type your own number to replace it.`}>assumed · change it if you know better</small>}
                  {k.hint && <small>{k.hint}</small>}
                </td>
                <td>
                  <input
                    className="num"
                    inputMode="decimal"
                    aria-label={`Amount for ${k.label}`}
                    value={k.value}
                    onChange={(e) => setKnown(k.id, "value", e.target.value)}
                  />
                </td>
                <td>
                  <input className="unit" aria-label={`Unit for ${k.label}`} value={k.unit} onChange={(e) => setKnown(k.id, "unit", e.target.value)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="want">
          <span className="unknown">?</span> <strong>Unknown:</strong>{" "}
          <input aria-label="What we want to find" value={p.want} onChange={(e) => onView({ want: e.target.value })} />
        </p>
        <ol className="plan">
          {p.steps.map((s, i) => (
            <li key={s.id}>
              <button type="button" className="linkish" onClick={() => setStepIndex(i)} aria-pressed={(stepIndex ?? p.steps.length - 1) === i}>
                {s.label}
              </button>
              {data?.steps[i] && <span className="kind"> · {data.steps[i].kind}</span>}
            </li>
          ))}
        </ol>
      </Card>

      <Card
        lane="representation"
        wide
        aside={multi && steps.length > 0 ? <span className="step-of">engine picture: step {(stepIndex ?? steps.length - 1) + 1} of {steps.length}</span> : undefined}
      >
        <div className="rep-split">
          <div className="rep-draw">
            <h3 className="rep-sub">Your drawing</h3>
            <SketchPad
              sketch={reconcile(p.sketch ?? EMPTY_SKETCH, p.knowns.map((k) => k.id))}
              knowns={p.knowns}
              want={p.want}
              answer={reveal && data ? data.answer.display : undefined}
              onChange={onSketch}
              fitKey={fitKey}
              onKnown={(id, value, unit) => onEdit({ knowns: p.knowns.map((k) => (k.id === id ? { ...k, value, unit } : k)) })}
            />
          </div>
          <div className="rep-engine">
            <h3 className="rep-sub">The engine's picture</h3>
            {st.state === "verified" && shownStep ? (
              <>
                {/* draws itself on opening, on stepping to another picture, or when the shape changes */}
                <div className="draw-host" ref={playOnce(`${p.id}:picture:${steps.indexOf(shownStep)}:${p.steps.map((x) => x.op).join(",")}`, markDrawOn)}>
                  <Picture data={shownStep.picture} reveal={reveal} title={shownStep.label} />
                </div>
                <p className="caption">{shownStep.label}</p>
              </>
            ) : st.state === "pending" ? (
              <p className="pending" role="status">Recalculating…</p>
            ) : st.state === "error" ? (
              <p className="error" role="alert">{st.message}</p>
            ) : st.state === "empty" ? (
              <p className="pending">No plan yet. Once there's one, the engine draws it here.</p>
            ) : null}
          </div>
        </div>
      </Card>

      <Card
        lane="reasoning"
        wide
        aside={
          <label className="symbols-toggle">
            <input type="checkbox" checked={symbols} onChange={(e) => setSymbols(e.target.checked)} /> symbols
          </label>
        }
      >
        <div className="actions">
          <button
            type="button"
            className="btn"
            disabled={p.hintsShown >= p.steps.length}
            onClick={() => onView({ hintsShown: Math.min(p.hintsShown + 1, p.steps.length) })}
          >
            Get a hint
          </button>
          <button type="button" className="btn btn-primary" disabled={st.state !== "verified"} onClick={() => onView({ revealed: true, hintsShown: p.steps.length })}>
            Check my numbers
          </button>
        </div>

        {!reveal && p.hintsShown > 0 && (
          <ol className="hints">
            {p.steps.slice(0, p.hintsShown).map((s, i) => (
              <li key={s.id}>
                <strong>Step {i + 1}{multi ? ` of ${p.steps.length}` : ""}:</strong> {s.label.toLowerCase()}
                {data?.steps[i] && <> — that's {article(data.steps[i].kind)}.</>}
                {i === p.hintsShown - 1 && data?.steps[i] && <HintQuestion step={data.steps[i]} />}
              </li>
            ))}
          </ol>
        )}

        {reveal && st.state === "verified" && data && (
          <ol className="working" ref={playOnce(`${p.id}:working`)} style={{ "--n": data.steps.length } as CSSProperties}>
            {data.steps.map((s, i) => (
              <li
                key={s.id}
                style={{ "--i": i } as CSSProperties}
                className={multi && (stepIndex ?? data.steps.length - 1) === i ? "is-shown" : undefined}
                // a mouse or Apple Pencil hovering, or a tap, shows this step's picture
                onPointerEnter={(e) => e.pointerType !== "touch" && setStepIndex(i)}
                onClick={() => setStepIndex(i)}
              >
                <h3>{multi ? `${i + 1}. ` : ""}{s.label}</h3>
                <p className="uses">
                  {s.inputs.map((inp, j) => (
                    <span
                      key={j}
                      className={`chip${focusRef === inp.ref ? " is-focus" : ""}`}
                      role="button"
                      tabIndex={0}
                      aria-pressed={focusRef === inp.ref}
                      // hover (mouse, Apple Pencil) shows where this number comes from; a tap or
                      // Enter pins it until tapped again
                      onPointerEnter={(e) => e.pointerType !== "touch" && setFocusRef(inp.ref)}
                      onPointerLeave={(e) => e.pointerType !== "touch" && setFocusRef(null)}
                      onClick={(e) => {
                        if ((e.nativeEvent as PointerEvent).pointerType === "mouse") return; // hover already shows it
                        setFocusRef((cur) => (cur === inp.ref ? null : inp.ref));
                      }}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter" && e.key !== " ") return;
                        e.preventDefault();
                        setFocusRef((cur) => (cur === inp.ref ? null : inp.ref));
                      }}
                      title={`${inp.role.replace("_", " ")}: ${inp.label}`}
                    >
                      {inp.label} {inp.display}
                    </span>
                  ))}
                </p>
                {s.say.map((line, j) => (
                  <p key={j} className="say">{line}</p>
                ))}
                {symbols && <pre className="math">{s.math.join("\n")}</pre>}
                <p className="result">= <strong className={i === data.steps.length - 1 ? "answer" : undefined}>{s.result.display}</strong></p>
              </li>
            ))}
          </ol>
        )}
        {reveal && st.state !== "verified" && <p className="pending">The working will appear when the numbers are checked.</p>}

        <div className="your-answer">
          <label>
            Your answer{" "}
            <input value={p.yourAnswer ?? ""} onChange={(e) => onView({ yourAnswer: e.target.value })} placeholder={data ? `in ${data.answer.unit || "plain numbers"}` : ""} />
          </label>
          {verdict === true && (
            <span className="ok cheer">
              <picture>
                <source media="(prefers-reduced-motion: no-preference)" srcSet={hopUrl(mascot(settings.mascot).id)} type="image/webp" />
                <img src={cheerUrl(mascot(settings.mascot).id)} width={48} height={48} alt="" />
              </picture>
              {reveal ? "✓ matches" : "✓ that's right"}
            </span>
          )}
          {verdict === false && <span className="no">not quite{reveal && data ? ` — the engine gets ${data.answer.display}` : ""}</span>}
        </div>
        <p className="engine-note">{data ? `Checked by ${data.engine} · exact arithmetic` : ""}</p>
        <TutorPanel problem={p} data={data} settings={settings} onOpenKeys={onOpenKeys} onEdit={onEdit} onKeep={onKeep} onAttach={onAttach} autoStart={autoStart} onAutoStartDone={onAutoStartDone} onDrew={(sk) => { onSketch(sk); setFitKey((k) => k + 1); }} />
      </Card>
    </div>
  );
}

function article(kind: string): string {
  return /^[aeiou]/i.test(kind) ? `an ${kind}` : `a ${kind}`;
}

function HintQuestion({ step }: { step: StepOut }) {
  const q: Record<string, string> = {
    scale: "How many times bigger is the new size than the old one?",
    percent_change: "Cut the starting amount into equal pieces. How many pieces is the change?",
    percent_of: "What is 10% of it? Build up from there.",
    as_percent: "Cut the whole into 100 equal pieces. How many of them does the part fill?",
    add: "Lay the pieces end to end. How long is the whole line?",
    subtract: "Start with the whole. What's left after you take the part away?",
    rectangle_area: "Picture rows of squares. How many in a row, and how many rows?",
    times: "How many copies, and how big is each one?",
    share: "Cut the whole into equal pieces, one for each. How big is one piece?",
    round_up_packs: "How many packs make it to the line? Remember you can't buy part of one.",
    convert: "How many of the small unit make one of the big unit?",
  };
  return <p className="hint-q">{q[step.op] ?? "What would you draw first?"}</p>;
}
