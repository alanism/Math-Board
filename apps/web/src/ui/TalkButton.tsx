// "Talk to Phaedra" in the top bar: Math Board is voice and board first, so talking is always one
// press away. It talks about the problem that's open; with none open it starts a new one.
import { useEffect, useState } from "react";
import { onCallState, requestCall } from "../assistant/call";
import { mascot as mascotOf } from "../assistant/mascots";
import type { AiSettings } from "../tutor/keys";
import type { CallState } from "../voice/session";
import { useEdition } from "../edition/edition";

export function TalkButton({ settings, onNeedKey, onNoProblem }: { settings: AiSettings; onNeedKey: () => void; onNoProblem: () => void }) {
  const [state, setState] = useState<CallState>("idle");
  const [why, setWhy] = useState<string | null>(null); // a failed call says why, right here
  useEffect(
    () =>
      onCallState((s, detail) => {
        setState(s);
        if (s === "failed") setWhy(detail ?? "The call couldn't start.");
        else if (s === "connecting" || s === "live") setWhy(null);
      }),
    [],
  );
  useEffect(() => {
    if (!why) return;
    const t = setTimeout(() => setWhy(null), 8000);
    return () => clearTimeout(t);
  }, [why]);
  const edition = useEdition();
  const canTalk = edition.canTalk(settings);
  const m = mascotOf(settings.mascot);
  const live = state === "live";
  const connecting = state === "connecting";
  return (
    <span className="talk-wrap">
    <button
      type="button"
      className={`btn talk${live ? " is-live" : ""}`}
      disabled={connecting}
      aria-label={live ? `End the call with ${m.name}` : `Talk to ${m.name}`}
      title={canTalk ? undefined : `${edition.talkSetup[0].toUpperCase()}${edition.talkSetup.slice(1)} to talk`}
      onClick={() => {
        if (!canTalk) return onNeedKey();
        if (live) return void requestCall("end");
        if (!requestCall("start")) onNoProblem();
      }}
    >
      {live ? (
        <>
          <span className="rec-dot" aria-hidden /> End call
        </>
      ) : connecting ? (
        "Connecting…"
      ) : (
        <>
          <span aria-hidden>🎙</span> <span className="talk-long">Talk to {m.name}</span>
          <span className="talk-short">Talk</span>
        </>
      )}
    </button>
    {why && (
      <span className="talk-why" role="alert">
        {why}
      </span>
    )}
    </span>
  );
}
