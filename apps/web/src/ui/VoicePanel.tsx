// Talk the problem through with the voice tutor (Eleven Realtime, the user's own key).
// Ending the call always releases the microphone, including when the problem changes.
import { useEffect, useRef, useState } from "react";
import { engine } from "../engine/client";
import type { EngineOk } from "../engine/protocol";
import type { Problem } from "../model/types";
import { voiceModel, type AiSettings } from "../tutor/keys";
import { mascot as mascotOf, setActivity } from "../assistant/mascots";
import { voiceInstructions, type Share } from "../tutor/prompt";
import { BrowserAudio } from "../voice/audio";
import { VoiceCall, type BoardEditor, type CallState, type Line } from "../voice/realtime";
import { applyBoardEdits } from "../tutor/boardedit";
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
  const call = useRef<VoiceCall | null>(null);
  const [lastEdit, setLastEdit] = useState<string | null>(null);
  // Each edit builds on the latest board, including the call's own earlier edits.
  const latest = useRef(p);
  latest.current = p;
  const heard = useRef<Line[]>([]);

  useEffect(() => () => void call.current?.end(), []); // leaving the problem ends the call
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
    if (autoStart && settings.elevenKey && (state === "idle" || state === "ended")) void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  if (!settings.elevenKey) {
    return (
      <p className="voice-off">
        <strong>Voice:</strong> <button type="button" className="linkish" onClick={onOpenKeys}>add your ElevenLabs key</button> to talk the problem through.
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
    const trusted = [p.issue, ...p.knowns.map((k) => k.value), ...(p.attachments ?? []).map((a) => (a.kind === "text" ? a.data.slice(0, 4000) : a.reading ?? ""))];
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
    const c = new VoiceCall(
      { key: settings.elevenKey, base: settings.elevenBase, model: voiceModel(settings), voice: m.voiceId, instructions: voiceInstructions(p, share, data, m), trusted },
      { audio: new BrowserAudio(), evaluate: (req) => engine().evaluate(req), onBoardEdit: onEdit ? onBoardEdit : undefined },
      { onState: (s, d) => { setState(s); setDetail(d); }, onLines: (l) => { heard.current = l; setLines(l); }, onCalculation: setCalcs },
    );
    call.current = c;
    await c.start();
  };

  const live = state === "live" || state === "connecting";
  const mmss = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div className="voice">
      <div className="actions">
        {!live ? (
          <button type="button" className="btn btn-primary" onClick={() => void start()}>🎙 Talk it through with {m.name}</button>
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
                <button type="button" className="linkish keep" onClick={() => onKeepLine(l.text, voiceModel(settings))}>Keep</button>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
