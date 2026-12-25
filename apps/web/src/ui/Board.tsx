// The four cards of one problem:
// Domain (the issue), Concept (knowns and the unknown), Representation (the picture), Reasoning (the working).
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { EnginePartial, StepOut, Waiting } from "../engine/protocol";
import { sameAnswer, sameNumber, shownResult, stateOf } from "../model/plan";
import { scrubbable } from "../model/scrub";
import { FRAMES } from "../model/templates";
import type { Known, Problem } from "../model/types";
import { alreadyKept, amountText, backToOriginal, isTrial, keepComparison, locate, makeOriginal, requestFor, trials, tryAgain } from "../model/whatif";
import { EMPTY_SKETCH, reconcile, type Sketch } from "../model/sketch";
import { answersTest, correctAnswer, freshQuestionUrl, missedBecause, practised } from "../model/results";
import { TestPicture } from "./TestPicture";
import { Picture, type Handles, type Legend } from "./Picture";
import { FollowPicture, followId } from "./FollowPicture";
import { StepForm, freeId } from "./PlanEditor";
import { KeptList, WhatIf } from "./WhatIf";
import { Words, type Mark } from "./Words";
import { useWorked } from "./useWorked";
import { ScrubInput } from "./ScrubInput";
import { Attachments, type OnAttach } from "./Attachments";
import type { AutoStart } from "./TutorPanel";
import { playOnce } from "./motion";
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
  onEdit: (change: Partial<Problem>, undoable?: boolean) => void; // input changes: bumps revision; a drag sends one undoable change, then the rest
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
  const data = st.state === "verified" ? st.data : undefined; // checked against the inputs on screen
  // Worked out for the inputs on screen: the whole answer, or as much as the filled-in numbers allow.
  const fresh = st.state === "verified" || st.state === "partial" ? st.data : undefined;
  const freshById = new Map((fresh?.steps ?? []).map((s) => [s.id, s]));
  // What to draw: the checked result, or while the engine catches up with a drag, its last one.
  const shown = shownResult(p);
  // Some numbers still blank: what's needed, and which steps wait for them.
  const partial: EnginePartial | undefined = shown && !shown.data.ok ? shown.data : undefined;
  const needIds = new Set(partial?.needs.map((n) => n.id));
  const waitingById = new Map((partial?.waiting ?? []).map((w) => [w.id, w]));
  const [focusRef, setFocusRef] = useState<string | null>(null); // a number in the working, hovered or pinned
  // A known pointed at in the table: by the mouse or Pencil, or by keyboard focus. Either one
  // lights up the words that gave it; the hover wins while there is one.
  const [rowHover, setRowHover] = useState<string | null>(null);
  const [rowFocus, setRowFocus] = useState<string | null>(null);
  const pointed = rowHover ?? focusRef ?? rowFocus;
  const [stepId, setStepId] = useState<string | null>(null); // the step pointed at in the plan or the working
  const [stepForm, setStepForm] = useState<string | null>(null); // the step being changed by hand, or "new"
  const [symbols, setSymbols] = useState(false);
  const [fitKey, setFitKey] = useState(0);
  // Your own drawing folds away until you want it; it stays open once there's ink on it.
  const inked = (p.sketch?.strokes.length ?? 0) + (p.sketch?.labels.length ?? 0) > 0;
  const [drawOpen, setDrawOpen] = useState(inked);
  useEffect(() => {
    if (inked) setDrawOpen(true);
  }, [inked]);
  const [pushed, setPushed] = useState(false); // the "drag a grip" note goes after the first push
  const frame = FRAMES.find((f) => f.id === p.kindId);
  const steps = shown?.data.steps ?? [];
  const multi = p.steps.length > 1;
  const reveal = !!p.revealed;
  // The picture opens a step at a time. Opening the last one is the same as checking the numbers.
  const opened = reveal ? p.steps.length : Math.min(p.followed ?? 0, Math.max(p.steps.length - 1, 0));
  const openTo = (count: number) => onView(count >= p.steps.length ? { followed: count, revealed: true, hintsShown: p.steps.length } : { followed: count });
  const goTo = (id: string) => {
    setStepId(id);
    document.getElementById(followId(p.id, id))?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  // A what-if: numbers on the board that aren't the ones the problem gives. The same plan is
  // worked out from the original numbers too, so the two can be named and compared.
  const tried = trials(p.knowns);
  const original = useWorked(tried.length ? requestFor(p.id, "original", backToOriginal(p.knowns), p.steps) : null);
  const legend: Legend | undefined =
    tried.length === 1
      ? { original: `original ${amountText(tried[0].original ?? "", tried[0].unit)}`, trying: `trying ${amountText(tried[0].value, tried[0].unit)}` }
      : tried.length > 1
        ? { original: "original numbers", trying: `trying ${tried.length} changes` }
        : undefined;
  const basePicture = (step: StepOut) => (legend ? original?.steps.find((s) => s.id === step.id)?.picture : undefined);
  const [justKept, setJustKept] = useState<string | null>(null);
  // Filling in a blank or replacing a guess gives the problem's number, not a what-if: while
  // such an amount is being typed, the original follows it.
  const filling = useRef(new Set<string>());

  // Typing over an assumed value makes it yours: the "assumed" tag goes.
  const setKnown = (id: string, field: keyof Known, value: string, undoable = true) =>
    onEdit(
      {
        knowns: p.knowns.map((k) =>
          k.id === id ? { ...k, [field]: value, ...(field === "value" ? { assumed: undefined, ...(filling.current.has(id) ? { original: value } : {}) } : {}) } : k,
        ),
      },
      undoable,
    );
  const back = (id?: string) => onEdit({ knowns: backToOriginal(p.knowns, id) });

  // Where the words give each number: the one being pointed at lights up; tried ones are underlined.
  const spanOf = (k: Known) => locate(p.issue, k);
  const marks: Mark[] = [];
  for (const k of tried) {
    const sp = spanOf(k);
    if (sp) marks.push({ ...sp, kind: "trial" });
  }
  const pointedKnown = pointed ? p.knowns.find((k) => k.id === pointed) : undefined;
  const pointedSpan = pointedKnown ? spanOf(pointedKnown) : null;
  if (pointedSpan) marks.push({ ...pointedSpan, kind: "focus" });

  // The knowns that feed a step's picture, by role: each one gets a grip on its bar.
  const handlesOf = (step: StepOut): Handles => {
    const handles: Handles = {};
    for (const inp of step.inputs) {
      const k = inp.ref ? p.knowns.find((x) => x.id === inp.ref) : undefined;
      if (k && scrubbable(k.value)) handles[inp.role] = { knownId: k.id, label: k.label, value: k.value, used: inp.value };
    }
    return handles;
  };
  const pushKnown = (id: string, value: string, undoable: boolean) => {
    setPushed(true);
    setKnown(id, "value", value, undoable);
  };
  const canPush = steps.some((s) => Object.keys(handlesOf(s)).length > 0);

  // A test question has the test's own answer to go by, plan or no plan. Trying other numbers
  // makes it a different question, so then the engine's answer counts.
  const test = p.fromTest;
  const byTest = test && !tried.length ? test : undefined;
  const verdict = !p.yourAnswer ? null : byTest ? answersTest(p.yourAnswer, byTest) : data ? sameAnswer(p.yourAnswer, data.answer.value, data.answer.unit) : null;
  const known = byTest ? correctAnswer(byTest) : data?.answer.display; // what the answer is compared with
  const amountId = (knownId: string) => `amount-${p.id}-${knownId}`;
  const fillIn = (knownId: string) => {
    const el = document.getElementById(amountId(knownId));
    el?.focus();
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  const labelOf = (id: string) => p.knowns.find((k) => k.id === id)?.label || "a number with no name";
  const usedBy = (id: string) => p.steps.some((s) => Object.values(s.inputs).flat().includes(id));
  const addKnown = () => {
    const id = freeId(p, "n");
    onEdit({ knowns: [...p.knowns, { id, label: "", value: "", unit: "", original: "" }] });
    requestAnimationFrame(() => document.getElementById(`name-${p.id}-${id}`)?.focus());
  };
  const waitsFor = (w: Waiting) => w.needs.map(labelOf).join(" and ");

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
          <Words value={p.issue} marks={marks} onChange={(issue) => onView({ issue })} />
        </Attachments>
        {test && (
          <p className="frame-note">
            <strong>{test.test} test.</strong> {[test.grade ? `Grade ${test.grade}` : "", test.standard, `${test.missed === "wrong" ? "you " : ""}${missedBecause(test)}`].filter(Boolean).join(" · ")}
          </p>
        )}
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
            {multi ? `Multi-step · ${p.steps.length} steps` : p.steps.length ? "One step" : "Not set up yet"}
          </span>
        }
      >
        <table className="knowns">
          <thead>
            <tr>
              <th>Known</th>
              <th>Amount</th>
              <th>Unit</th>
              <th aria-label="Remove" />
            </tr>
          </thead>
          <tbody>
            {p.knowns.map((k) => {
              const trying = isTrial(k);
              const sp = spanOf(k);
              return (
              <tr
                key={k.id}
                className={[pointed === k.id ? "is-focus" : "", k.assumed ? "is-assumed" : "", needIds.has(k.id) ? "is-needed" : "", trying ? "is-trial" : ""].join(" ").trim() || undefined}
                // pointing at a known (mouse, Pencil or Tab) lights up the words that gave it
                onPointerEnter={(e) => e.pointerType !== "touch" && setRowHover(k.id)}
                onPointerLeave={(e) => e.pointerType !== "touch" && setRowHover((cur) => (cur === k.id ? null : cur))}
                onFocus={() => setRowFocus(k.id)}
                onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setRowFocus((cur) => (cur === k.id ? null : cur))}
              >
                <td>
                  <input id={`name-${p.id}-${k.id}`} aria-label={`Name of ${k.label || "the new number"}`} placeholder="what is it?" value={k.label} onChange={(e) => setKnown(k.id, "label", e.target.value)} />
                  {k.assumed && <small className="assumed-tag" title={`${mascot(settings.mascot).name}'s best guess. Type your own number to replace it.`}>assumed · change it if you know better</small>}
                  {k.hint && <small>{k.hint}</small>}
                </td>
                <td>
                  <ScrubInput
                    id={amountId(k.id)}
                    className={`num${trying ? " is-trying" : ""}`}
                    inputMode="decimal"
                    placeholder={needIds.has(k.id) ? "?" : undefined}
                    aria-label={`Amount for ${k.label}`}
                    aria-description={[trying ? `Trying ${amountText(k.value, k.unit)}; the original is ${amountText(k.original ?? "", k.unit)}. Escape puts it back.` : "", sp ? `From the words: ${p.issue.slice(sp.start, sp.end)}.` : ""].join(" ").trim() || undefined}
                    value={k.value}
                    onFocus={() => {
                      if (!(k.original ?? "").trim() || k.assumed) filling.current.add(k.id);
                    }}
                    onBlur={() => filling.current.delete(k.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && trying) {
                        e.preventDefault();
                        back(k.id);
                      }
                    }}
                    onChange={(value, undoable) => {
                      setPushed(true);
                      setKnown(k.id, "value", value, undoable);
                    }}
                  />
                  {trying && (
                    <small className="trial-note">
                      <span className="trial-tag">trying</span> original {amountText(k.original ?? "", k.unit)}{" "}
                      <button type="button" className="linkish" onClick={() => back(k.id)} aria-label={`Put ${k.label} back to ${amountText(k.original ?? "", k.unit)}`}>
                        back
                      </button>
                    </small>
                  )}
                </td>
                <td>
                  <input className="unit" aria-label={`Unit for ${k.label}`} value={k.unit} onChange={(e) => setKnown(k.id, "unit", e.target.value)} />
                </td>
                <td className="row-end">
                  {!usedBy(k.id) && (
                    <button type="button" className="remove" aria-label={`Remove ${k.label || "this number"}`} title="Remove" onClick={() => onEdit({ knowns: p.knowns.filter((x) => x.id !== k.id) })}>×</button>
                  )}
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
        {p.knowns.length < 32 && <button type="button" className="linkish add-row" onClick={addKnown}>+ Add a number</button>}
        <p className="want">
          <span className="unknown">?</span> <strong>Unknown:</strong>{" "}
          <input aria-label="What we want to find" value={p.want} onChange={(e) => onView({ want: e.target.value })} />
        </p>
        <ol className="plan">
          {p.steps.map((s) => {
            const w = waitingById.get(s.id);
            return (
              <li key={s.id} className={w ? "is-waiting" : undefined}>
                {w ? (
                  <span>{s.label}</span>
                ) : (
                  <button type="button" className="linkish" onClick={() => goTo(s.id)} aria-pressed={stepId === s.id}>
                    {s.label}
                  </button>
                )}
                {w ? <span className="kind"> · waiting for {waitsFor(w)}</span> : freshById.get(s.id) && <span className="kind"> · {freshById.get(s.id)!.kind}</span>}{" "}
                <button type="button" className="linkish quiet" aria-label={`Change the step ${s.label}`} onClick={() => setStepForm(s.id)}>change</button>
                {!usedBy(s.id) && (
                  <button type="button" className="remove" aria-label={`Remove the step ${s.label}`} title="Remove" onClick={() => onEdit({ steps: p.steps.filter((x) => x.id !== s.id) })}>×</button>
                )}
              </li>
            );
          })}
        </ol>
        {stepForm ? (
          <StepForm key={stepForm} problem={p} step={p.steps.find((s) => s.id === stepForm)} onSave={onEdit} onClose={() => setStepForm(null)} />
        ) : (
          p.steps.length < 12 && <button type="button" className="linkish add-row" onClick={() => setStepForm("new")}>+ Add a step</button>
        )}
      </Card>

      <Card
        lane="representation"
        wide
        aside={
          multi && steps.length ? (
            <>
              <span className="step-of">{opened} of {p.steps.length} steps shown</span>
              {opened > 0 && <button type="button" className="linkish" onClick={() => onView({ followed: 0, revealed: false })}>start over</button>}
            </>
          ) : undefined
        }
      >
        {/* The engine's picture takes the stage; your own drawing opens beside it when wanted. */}
        <div className={`rep${drawOpen || test?.picture ? " with-drawing" : ""}`}>
          {test?.picture && (
            <div className="rep-test">
              <h3 className="rep-sub">The question's picture</h3>
              <TestPicture data={test.picture} />
            </div>
          )}
          <div className="rep-engine">
            <h3 className="rep-sub">The engine's picture</h3>
            {shown && steps.length ? (
              <>
                {multi && !reveal && <p className="push-note">Follow it a step at a time. Say what you expect, then show it.</p>}
                <FollowPicture
                  problemId={p.id}
                  plan={p.steps}
                  steps={steps}
                  waiting={waitingById}
                  waitsFor={waitsFor}
                  opened={opened}
                  onOpen={openTo}
                  pointed={stepId}
                  stale={shown.stale}
                  explain={!reveal}
                  picture={(step, open) => <Picture data={step.picture} reveal={open} title={step.label} handles={handlesOf(step)} onHandle={pushKnown} base={basePicture(step)} legend={legend} />}
                />
                {shown.stale && <p className="caption"><span className="stale-note" role="status">working it out…</span></p>}
                {canPush && !pushed && <p className="push-note">Drag a grip on the picture, or an amount above, and watch what follows.</p>}
              </>
            ) : st.state === "pending" ? (
              <p className="pending" role="status">Recalculating…</p>
            ) : st.state === "error" ? (
              <p className="error" role="alert">{st.message}</p>
            ) : st.state === "empty" ? (
              <p className="pending">{test ? `This one isn't set up for you. Draw it, work it out your way and type your answer below, or ask ${mascot(settings.mascot).name} to set it up.` : "No plan yet. Add your numbers and a step above, and the engine draws it here."}</p>
            ) : null}
            {tried.length > 0 && (
              <WhatIf
                tried={tried}
                answerLabel={p.steps[p.steps.length - 1]?.label ?? "Answer"}
                original={original}
                now={shown}
                reveal={reveal}
                kept={alreadyKept(p)}
                onBack={() => back()}
                onKeep={() => {
                  const c = keepComparison(p);
                  onKeep({ kept: [...(p.kept ?? []), c] });
                  setJustKept(c.id);
                }}
                onMakeOriginal={() => onKeep(makeOriginal(p))}
              />
            )}
            {partial && <StillNeeded partial={partial} hintOf={(id) => p.knowns.find((k) => k.id === id)?.hint} onFill={fillIn} drawn={steps.length > 0} />}
            {(p.kept?.length ?? 0) > 0 && (
              <KeptList
                problemId={p.id}
                kept={p.kept!}
                justKept={justKept}
                onNote={(id, note) => onView({ kept: p.kept!.map((c) => (c.id === id ? { ...c, note } : c)) })}
                onRemove={(id) => onKeep({ kept: p.kept!.filter((c) => c.id !== id) })}
                onTryAgain={(c) => onEdit({ knowns: tryAgain(p.knowns, c) })}
              />
            )}
            {!drawOpen && (
              <p className="draw-own">
                <button type="button" className="btn" onClick={() => setDrawOpen(true)}>✎ Draw your own</button>
                <span>Sketch it your way, next to the engine's.</span>
              </p>
            )}
          </div>
          {drawOpen && (
            <div className="rep-draw">
              <h3 className="rep-sub">
                Your drawing{" "}
                <button type="button" className="linkish fold" onClick={() => setDrawOpen(false)}>fold away</button>
              </h3>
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
          )}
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
          <button
            type="button"
            className="btn btn-primary"
            // with a number still blank it shows the steps that are worked out, and which ones wait
            disabled={!fresh?.steps.length && !(test && st.state === "empty")}
            onClick={() => onView({ revealed: true, hintsShown: p.steps.length })}
          >
            Check my numbers
          </button>
        </div>

        {!reveal && p.hintsShown > 0 && (
          <ol className="hints">
            {p.steps.slice(0, p.hintsShown).map((s, i) => (
              <li key={s.id}>
                <strong>Step {i + 1}{multi ? ` of ${p.steps.length}` : ""}:</strong> {s.label.toLowerCase()}
                {freshById.get(s.id) && <> — that's {article(freshById.get(s.id)!.kind)}.</>}
                {i === p.hintsShown - 1 && freshById.get(s.id) && <HintQuestion step={freshById.get(s.id)!} />}
              </li>
            ))}
          </ol>
        )}

        {reveal && shown && (
          <ol className={`working${shown.stale ? " is-stale" : ""}`} ref={playOnce(`${p.id}:working`)} style={{ "--n": p.steps.length } as CSSProperties}>
            {p.steps.map((ps, i) => {
              const w = waitingById.get(ps.id);
              const s = steps.find((x) => x.id === ps.id);
              if (w) return (
                <li key={ps.id} style={{ "--i": i } as CSSProperties} className="is-waiting">
                  <h3>{multi ? `${i + 1}. ` : ""}{ps.label}</h3>
                  <p className="say">Waiting for {waitsFor(w)}.</p>
                </li>
              );
              if (!s) return null;
              return (
              <li
                key={s.id}
                style={{ "--i": i } as CSSProperties}
                className={multi && stepId === s.id ? "is-shown" : undefined}
                // a mouse or Apple Pencil hovering, or a tap, shows this step's picture
                onPointerEnter={(e) => e.pointerType !== "touch" && setStepId(s.id)}
                onClick={() => setStepId(s.id)}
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
                <p className="result">= <strong className={i === p.steps.length - 1 ? "answer" : undefined}>{s.result.display}</strong></p>
              </li>
              );
            })}
          </ol>
        )}
        {reveal && test && <p className="test-answer">The test's answer: <strong>{correctAnswer(test)}</strong></p>}
        {reveal && !shown && !(test && st.state === "empty") && <p className="pending">The working will appear when the numbers are checked.</p>}

        <div className="your-answer">
          <label>
            Your answer{" "}
            <input value={p.yourAnswer ?? ""} onChange={(e) => onView({ yourAnswer: e.target.value })} placeholder={data && sameNumber(data.answer.value, data.answer.value) !== null ? `in ${data.answer.unit || "plain numbers"}` : ""} />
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
          {verdict === false && <span className="no">not quite{reveal && known ? ` — ${byTest ? "the test's answer is" : "the engine gets"} ${known}` : ""}</span>}
          {verdict === null && p.yourAnswer?.trim() && known && <span className="pending">{reveal ? `compare it with ${known}` : "it may be right in another form: check my numbers to compare"}</span>}
        </div>
        {test && practised(p) && (
          <p className="try-fresh">
            This was practice, so your test result stays as it was. To see if it sticks, <a href={freshQuestionUrl(test)} target="_blank" rel="noreferrer">try a fresh one on the test</a>: {[test.test, test.grade ? `grade ${test.grade}` : test.grade === 0 ? "kindergarten" : "", test.standard].filter(Boolean).join(", ")}.
          </p>
        )}
        <p className="engine-note">{data ? `Checked by ${data.engine} · exact arithmetic` : fresh?.steps.length ? `Worked out so far by ${fresh.engine} · exact arithmetic` : ""}</p>
        <TutorPanel problem={p} data={data} settings={settings} onOpenKeys={onOpenKeys} onEdit={onEdit} onKeep={onKeep} onAttach={onAttach} autoStart={autoStart} onAutoStartDone={onAutoStartDone} onDrew={(sk) => { onSketch(sk); setDrawOpen(true); setFitKey((k) => k + 1); }} />
      </Card>
    </div>
  );
}

/** A blank is honest: the board works out everything that doesn't need it and says what does. */
function StillNeeded({ partial, hintOf, onFill, drawn }: { partial: EnginePartial; hintOf: (id: string) => string | undefined; onFill: (id: string) => void; drawn: boolean }) {
  // Name what it finishes: the last step waiting, which is the answer in any sensible plan.
  const last = partial.waiting[partial.waiting.length - 1]?.label ?? "";
  const finishes = /^[A-Z][a-z]/.test(last) ? last[0].toLowerCase() + last.slice(1) : last;
  return (
    <div className="still-needed" role="status">
      <h4>Still needed</h4>
      <ul>
        {partial.needs.map((n) => (
          <li key={n.id}>
            <button type="button" className="linkish" onClick={() => onFill(n.id)}>{n.label}</button>
            {n.problem ? <span className="still-problem"> · {n.problem}</span> : hintOf(n.id) ? <span className="still-hint"> · {hintOf(n.id)}</span> : null}
          </li>
        ))}
      </ul>
      <p className="still-then">
        {drawn ? "Everything else is worked out. " : ""}Fill {partial.needs.length > 1 ? "them" : "it"} in and the engine works out {finishes}.
      </p>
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
    enough: "Line up what you have and what you need from the same start. Which one reaches further?",
    typical: "Put them in order. Which one has as many below it as above it?",
    convert: "How many of the small unit make one of the big unit?",
  };
  return <p className="hint-q">{q[step.op] ?? "What would you draw first?"}</p>;
}
