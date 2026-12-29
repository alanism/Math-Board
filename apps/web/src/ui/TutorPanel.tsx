// Ask the tutor (the provider the user chose, with their own key). Numbers in replies come only from
// the local engine; anything else is hidden. The user chooses what to share and what to keep.
import { useEffect, useRef, useState } from "react";
import { engine } from "../engine/client";
import type { EngineOk } from "../engine/protocol";
import { newId } from "../model/templates";
import type { Problem } from "../model/types";
import { applyFrame, runTurn, type TutorTurn } from "../tutor/tutor";
import type { AiSettings } from "../tutor/keys";
import { askTutor, textEffort, textModel } from "../tutor/providers";
import { mascot as mascotOf, setActivity } from "../assistant/mascots";
import { TutorError } from "../tutor/chat";
import type { Share, TutorMode } from "../tutor/prompt";
import { VoicePanel } from "./VoicePanel";
import { drawingSvg, snapshotPng, standaloneSvg } from "../tutor/boardview";
import { UNKNOWN_REF, EMPTY_SKETCH, type Sketch } from "../model/sketch";
import { readPending, type OnAttach } from "./Attachments";
import { useEdition } from "../edition/edition";

const history = new Map<string, TutorTurn[]>(); // this session's conversation, per problem

export interface TutorPanelProps {
  problem: Problem;
  data?: EngineOk;
  settings: AiSettings;
  onOpenKeys: () => void;
  onEdit: (change: Partial<Problem>) => void;
  onKeep: (change: Partial<Problem>) => void; // undoable, no recalculation
  onDrew: (sketch: Sketch) => void; // the tutor's drawing, as one undoable change
  onAttach: OnAttach;
  autoStart?: AutoStart | null; // a problem just started by talking or typing: run it once
  onAutoStartDone?: () => void;
}

/** How a problem started from New problem gets going: read the photos, then the tutor or a call. */
export interface AutoStart {
  mode: TutorMode; // "start" or "homework"
  voice: boolean;
}

export function TutorPanel({ problem: p, data, settings, onOpenKeys, onEdit, onKeep, onDrew, onAttach, autoStart, onAutoStartDone }: TutorPanelProps) {
  const edition = useEdition();
  const canType = edition.canType(settings);
  const canTalk = edition.canTalk(settings);
  const [share, setShare] = useState<Share>({ issue: true, knowns: true, drawing: false, files: true });
  const [voiceNow, setVoiceNow] = useState(false); // start the call once, after the photos are read
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState<TutorMode | "read" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<TutorTurn[]>(() => history.get(p.id) ?? []);
  // Replies already on screen when the panel opened don't soak in again; only new ones do.
  const [asked, setAsked] = useState(0); // replies added since the panel opened

  const keepVoice = (text: string, model: string) =>
    onKeep({ notes: [...(p.notes ?? []), { id: newId("n"), text, mode: "voice", model, at: Date.now() }] });
  const voice = <VoicePanel problem={p} data={data} share={share} settings={settings} onOpenKeys={onOpenKeys} onKeepLine={keepVoice} onEdit={onEdit} autoStart={voiceNow} />;

  // Started from New problem: read the photos, then start the call or the tutor, once.
  const started = useRef(false);
  useEffect(() => {
    if (!autoStart || started.current) return;
    started.current = true;
    onAutoStartDone?.();
    void (async () => {
      let ready = p;
      if (canType && (p.attachments ?? []).some((a) => a.kind === "image" && !a.reading)) {
        setBusy("read");
        try {
          const read = await readPending(p.attachments ?? [], settings, onAttach);
          ready = { ...p, attachments: (p.attachments ?? []).map((a) => (read[a.id] ? { ...a, reading: read[a.id] } : a)) };
        } catch {
          setError(`${mascotOf(settings.mascot).name} couldn't read the photos just now; you can open them and press Read again.`);
        }
        setBusy(null);
      }
      if (autoStart.voice && canTalk) setVoiceNow(true);
      else if (canType) void ask(autoStart.mode, ready);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  if (!canType) {
    return (
      <div className="tutor tutor-off">
        {edition.typeSetup && (
          <p>
            <strong>{mascotOf(settings.mascot).name}:</strong> <button type="button" className="linkish" onClick={onOpenKeys}>{edition.typeSetup}</button> to ask for help framing, hints in your own words, or a check with explanations.
          </p>
        )}
        {voice}
      </div>
    );
  }

  const m = mascotOf(settings.mascot);
  const ask = async (mode: TutorMode, prob: typeof p = p) => {
    const p_ = prob;
    setBusy(mode);
    setError(null);
    setActivity("tutor", "working");
    try {
      const sees = share.drawing || mode === "draw";
      const shareNow = sees ? { ...share, drawing: true } : share;
      const snapshot = sees ? await boardSnapshot(p_) : undefined;
      const turn = await runTurn(p_, mode, mode === "ask" ? question : "", shareNow, data, {
        snapshot,
        chat: askTutor(settings),
        evaluate: (req) => engine().evaluate(req),
        model: textModel(settings),
        effort: textEffort(settings),
        mascot: m,
      });
      if (turn.edit) onEdit(turn.edit.change); // the companion's changes to the cards: one undo
      if (turn.drawing && turn.drawn.length) onDrew(turn.drawing);
      const next = [...turns, turn].slice(-20);
      history.set(p.id, next);
      setTurns(next);
      setAsked((n) => n + 1);
      if (mode === "ask") setQuestion("");
    } catch (err) {
      setError(err instanceof TutorError ? err.message : "Something went wrong asking the tutor.");
    } finally {
      setBusy(null);
      setActivity("tutor", null);
    }
  };

  const keep = (t: TutorTurn) =>
    onKeep({ notes: [...(p.notes ?? []), { id: newId("n"), text: t.reply, mode: t.mode, model: t.model, at: Date.now() }] });

  return (
    <div className="tutor">
      <div className="tutor-head">
        <strong>Ask {m.name}</strong>
        <span className="tutor-share" role="group" aria-label="What to share with the tutor">
          share:
          {(["issue", "knowns", "drawing", ...((p.attachments?.length ?? 0) > 0 ? (["files"] as const) : [])] as const).map((k) => (
            <label key={k} className="chip-toggle">
              <input type="checkbox" checked={share[k] !== false} onChange={(e) => setShare((s) => ({ ...s, [k]: e.target.checked }))} />
              {k === "knowns" ? "knowns & plan" : k === "files" ? "photos & files" : k}
            </label>
          ))}
        </span>
      </div>
      <div className="actions">
        {p.steps.length === 0 ? (
          <button type="button" className="btn btn-primary" disabled={!!busy || (!p.issue.trim() && !(p.attachments?.length ?? 0))} onClick={() => ask("start")}>
            {busy === "start" ? "Setting it up…" : "Set it up for me"}
          </button>
        ) : (
          <button type="button" className="btn" disabled={!!busy} onClick={() => ask("frame")}>{busy === "frame" ? "Thinking…" : "Help me frame this"}</button>
        )}
        {(p.attachments?.length ?? 0) > 0 && (
          <button type="button" className="btn" disabled={!!busy} onClick={() => ask("homework")}>{busy === "homework" ? "Reading the work…" : "Help with homework"}</button>
        )}
        {(p.steps.length > 0 || (p.attachments?.length ?? 0) > 0) && (
          <button type="button" className="btn" disabled={!!busy} onClick={() => ask("real")}>{busy === "real" ? "Thinking…" : "Make it real"}</button>
        )}
        <button type="button" className="btn" disabled={!!busy} onClick={() => ask("hint")}>{busy === "hint" ? "Thinking…" : "Hint in words"}</button>
        <button type="button" className="btn" disabled={!!busy || !data} onClick={() => ask("check")}>{busy === "check" ? "Thinking…" : "Explain the check"}</button>
        <button type="button" className="btn" disabled={!!busy} onClick={() => ask("draw")}>{busy === "draw" ? "Drawing…" : "Draw it for me"}</button>
      </div>
      <form
        className="tutor-ask"
        onSubmit={(e) => {
          e.preventDefault();
          if (question.trim()) void ask("ask");
        }}
      >
        <input aria-label="Ask about this problem" placeholder="Ask about this problem…" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={1000} />
        <button type="submit" className="btn" disabled={!!busy || !question.trim()}>{busy === "ask" ? "…" : "Ask"}</button>
      </form>
      {busy === "read" && <p className="attach-busy" role="status">{m.name} is reading your photos…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {voice}

      <ol className="tutor-turns" aria-live="polite">
        {turns.map((t, i) => (
          <li key={i} className={`tutor-turn${i >= turns.length - asked ? " is-new" : ""}`}>
            <p className="tutor-q">{t.question}</p>
            {t.frame && (
              <div className="frame-proposal">
                <p><strong>Proposed frame:</strong> {t.frame.title}. Unknown: {t.frame.want}.</p>
                <ul>
                  {t.frame.knowns.map((k) => (
                    <li key={k.id} className={t.frame!.unverified.includes(k.id) ? "unverified" : undefined}>
                      {k.label}: {k.value} {k.unit}
                      {t.frame!.unverified.includes(k.id) && <span className="guard-note"> (not in your words: check it)</span>}
                    </li>
                  ))}
                  {t.frame.missing.map((m, j) => (
                    <li key={`m${j}`} className="missing">? {m} (not given)</li>
                  ))}
                </ul>
                <ol>
                  {t.frame.steps.map((s) => (
                    <li key={s.id}>{s.label}</li>
                  ))}
                </ol>
                <p className="frame-check">
                  {t.frame.check.ok
                    ? `The engine checks it: ${t.frame.check.shape}.`
                    : t.frame.missing.length
                      ? "Fill in what's missing and the engine will check it."
                      : `The engine can't use it yet: ${t.frame.check.error}`}
                </p>
                <button type="button" className="btn btn-primary" disabled={!t.frame.check.ok && !t.frame.missing.length} onClick={() => onEdit(applyFrame(p, t.frame!))}>
                  Use this frame
                </button>
              </div>
            )}
            {t.frameError && !t.frame && <p className="error">The tutor's frame couldn't be used: {t.frameError}</p>}
            <p className="tutor-a">{t.reply}</p>
            {t.edit && (
              <p className="tutor-drew">
                {m.name} changed the board: {t.edit.summary.join("; ")}. Ctrl+Z undoes it.
                {t.edit.errors.length > 0 && <span className="guard-note"> Some changes couldn't be made: {t.edit.errors.slice(0, 3).join("; ")}.</span>}
              </p>
            )}
            {t.drawn.length > 0 && <p className="tutor-drew">{m.name} drew {t.drawn.length} thing{t.drawn.length === 1 ? "" : "s"} on your board in green. Ctrl+Z removes them.</p>}
            {t.hidden.length > 0 && (
              <p className="guard-note">
                {t.leakedAnswer ? "The answer was hidden because you asked for a hint. " : ""}
                {t.hidden.length - (t.leakedAnswer ? 1 : 0) > 0 ? "A number the engine didn't calculate was hidden (▢)." : ""}
              </p>
            )}
            <p className="tutor-meta">
              {m.name} · {t.model} · {t.calculations ? `${t.calculations} engine calculation${t.calculations === 1 ? "" : "s"}` : "no calculations"}
              {" · "}
              <button type="button" className="linkish" onClick={() => keep(t)}>Keep as note</button>
            </p>
          </li>
        ))}
      </ol>

      {(p.notes?.length ?? 0) > 0 && (
        <div className="notes">
          <h3>Kept notes</h3>
          {p.notes!.map((n) => (
            <div key={n.id} className="note">
              <p>{n.text}</p>
              <p className="tutor-meta">
                tutor · {n.mode} · {n.model} · {new Date(n.at).toLocaleDateString()}{" "}
                <button type="button" className="linkish" onClick={() => onKeep({ notes: p.notes!.filter((x) => x.id !== n.id) })}>Remove</button>
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** The drawing (with a coordinate grid) beside the engine's picture, as one PNG. */
async function boardSnapshot(p: Problem): Promise<string | undefined> {
  try {
    const label = (ref: string) => {
      if (ref === UNKNOWN_REF) return `? ${p.want}`;
      const k = p.knowns.find((x) => x.id === ref);
      return k ? `${k.value} ${k.unit} (${k.label})` : ref;
    };
    const engineEl = document.querySelector<SVGSVGElement>(".rep-engine .is-now svg") ?? document.querySelector<SVGSVGElement>(".rep-engine svg");
    return await snapshotPng(drawingSvg(p.sketch ?? EMPTY_SKETCH, label), engineEl ? standaloneSvg(engineEl) : undefined);
  } catch {
    return undefined; // the JSON still describes the board
  }
}
