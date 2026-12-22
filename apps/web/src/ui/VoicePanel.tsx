// Talk the problem through with the voice companion. The edition makes the call: Eleven
// Realtime with the user's own key (local), or GPT-Live through Math Board's server (cloud).
// Ending the call always releases the microphone, including when the problem changes.
import { useEffect, useRef, useState } from "react";
import { engine } from "../engine/client";
import type { EngineOk } from "../engine/protocol";
import type { Problem } from "../model/types";
import type { AiSettings } from "../tutor/keys";
import { mascot as mascotOf, setActivity } from "../assistant/mascots";
import { testNumbers, voiceInstructions, type Share } from "../tutor/prompt";
import type { BoardEditor } from "../voice/tools";
import type { CallState, Line, VoiceSession } from "../voice/session";
import { useEdition } from "../edition/edition";
import { applyBoardEdits } from "../tutor/boardedit";
import { onCallRequest, setCallState } from "../assistant/call";
import { toRequest } from "../model/plan";

export function VoicePanel({ problem: p, data, share, settings, onOpenKeys, onKeepLine, onEdit, autoStart }: {
  problem: Problem;
  data?: EngineOk;
  share: Share;
  settings: AiSettings;
  onOpenKeys: () => void;
  onKeepLine: (text: string, model: string) => void;
  onEdit?: (change: Partial<Problem>) => void; // the companion builds the board as you talk
  autoStart?: boolean; // started from New problem with "Talk it through"
}) {
  const [state, setState] = useState<CallState>("idle");
  const [detail, setDetail] = useState<string | undefined>();
  const [lines, setLines] = useState<Line[]>([]);
  const [calcs, setCalcs] = useState(0);
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const edition = useEdition();
  const canTalk = edition.canTalk(settings);
  const call = useRef<VoiceSession | null>(null);
  const [lastEdit, setLastEdit] = useState<string | null>(null);
  // Each edit builds on the latest board, including the call's own earlier edits.
  const latest = useRef(p);
  latest.current = p;
  const heard = useRef<Line[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const startRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => () => void call.current?.end(), []); // leaving the problem ends the call
  // The top bar's "Talk to …" button starts and ends calls, and shows how this one is going.
  useEffect(() => setCallState(state, state === "failed" ? detail : undefined), [state, detail]);
  useEffect(() => () => setCallState("idle"), []);
  useEffect(
    () =>
      onCallRequest((r) => {
        if (r === "end") void call.current?.end();
        else if (call.current?.state !== "live" && call.current?.state !== "connecting") void startRef.current?.();
      }),
    [],
  );
  useEffect(() => {
    if (state === "live") box.current?.scrollIntoView({ block: "center", behavior: "smooth" }); // the transcript
  }, [state]);
  useEffect(() => {
    setActivity("voice", state === "live" ? "listening" : state === "connecting" ? "working" : null);
    return () => setActivity("voice", null);
  }, [state]);
  const m = mascotOf(settings.mascot);
  useEffect(() => {
    if (state !== "live") return;
    const t0 = Date.now();
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [state]);

  useEffect(() => {
    if (autoStart && canTalk && (state === "idle" || state === "ended")) void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  if (!canTalk) {
    return (
      <p className="voice-off">
        <strong>Voice:</strong> <button type="button" className="linkish" onClick={onOpenKeys}>{edition.talkSetup}</button> to talk the problem through.
      </p>
    );
  }

  const start = async () => {
    setLines([]);
    setCalcs(0);
    setSeconds(0);
    setMuted(false);
    setDetail(undefined);
    setLastEdit(null);
    const trusted = [p.issue, testNumbers(p.fromTest), ...p.knowns.map((k) => k.value), ...(p.attachments ?? []).map((a) => (a.kind === "text" ? a.data.slice(0, 4000) : a.reading ?? ""))];
    const onBoardEdit: BoardEditor = async (actions, allowed) => {
      const cur = latest.current;
      const res = applyBoardEdits({ title: cur.title, want: cur.want, knowns: cur.knowns, steps: cur.steps }, actions, allowed);
      if (res.summary.length && onEdit) {
        // An empty issue card gets what you said, in your own words, never the companion's.
        const said = heard.current.filter((l) => l.who === "you" && l.final).map((l) => l.text).join(" ").trim();
        const change: Partial<Problem> = { ...res.change, ...(cur.issue.trim() || !said ? {} : { issue: said.slice(0, 4000) }) };
        latest.current = { ...cur, ...change };
        onEdit(change);
        setLastEdit(res.summary.join("; "));
      }
      const board = { ...latest.current, ...res.change };
      const check = board.steps.length ? await engine().evaluate(toRequest({ ...board, rev: 0 })) : undefined;
      return { applied: res.summary, errors: res.errors, values: res.change.knowns.map((k) => k.value), check };
    };
    const c = edition.createCall(
      { settings, mascot: m, instructions: voiceInstructions(p, share, data, m), trusted, evaluate: (req) => engine().evaluate(req), onBoardEdit: onEdit ? onBoardEdit : undefined },
      { onState: (s, d) => { setState(s); setDetail(d); }, onLines: (l) => { heard.current = l; setLines(l); }, onCalculation: setCalcs },
    );
    call.current = c;
    await c.start();
  };

  startRef.current = start;
  const live = state === "live" || state === "connecting";
  const mmss = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div className="voice" ref={box}>
      <div className="actions">
        {!live ? (
          state === "idle" && <span className="voice-hint">🎙 Talk to {m.name} from the top bar: what you say lands on the board.</span>
        ) : (
          <>
            <button type="button" className="btn btn-primary" onClick={() => void call.current?.end()}>End call</button>
            <button type="button" className="btn" aria-pressed={muted} disabled={state !== "live"} onClick={() => { setMuted(!muted); call.current?.setMuted(!muted); }}>
              {muted ? "Unmute" : "Mute"}
            </button>
          </>
        )}
        <span className={`call-state call-${state}`} role="status">
          {state === "connecting" && "Connecting…"}
          {state === "live" && <><span className="rec-dot" aria-hidden /> {muted ? "Muted" : "Listening"} · {mmss} · {calcs ? `${calcs} engine calculation${calcs === 1 ? "" : "s"}` : "numbers come from the engine"}</>}
          {state === "ended" && `Call ended${seconds ? ` · ${mmss}` : ""}. The microphone is off.`}
          {state === "failed" && (detail ?? "The call couldn't start.")}
        </span>
      </div>
      {lastEdit && <p className="tutor-drew">{m.name} changed the board: {lastEdit}. Ctrl+Z undoes it.</p>}
      {lines.length > 0 && (
        <ol className="voice-lines" aria-live="polite">
          {lines.map((l) => (
            <li key={l.id} className={`voice-line ${l.who}`}>
              <strong>{l.who === "you" ? "You" : m.name}:</strong> {l.text}
              {l.unchecked && (
                <span className="guard-note"> The tutor said {l.unchecked.join(", ")}, which the engine didn't calculate. Treat it as unchecked.</span>
              )}
              {l.who === "tutor" && l.final && !l.unchecked && (
                <button type="button" className="linkish keep" onClick={() => onKeepLine(l.text, edition.voiceLabel(settings))}>Keep</button>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
