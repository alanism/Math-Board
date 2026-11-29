// Tutor evals page (evals.html). Uses the keys saved in Math Board on this device.
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { getSetting, putSetting } from "../model/store";
import { loadSettings, type AiSettings } from "../tutor/keys";
import { CASES, VOICE_CASE_IDS } from "./cases";
import type { CaseResult, RunRecord } from "./grade";
import { runText, runVoice } from "./run";
import "../styles/app.css";

declare global {
  interface Window {
    __evals?: { text?: RunRecord; voice?: RunRecord; progress?: string };
  }
}

function Evals() {
  const [s, setS] = useState<AiSettings | null>(null);
  const [runs, setRuns] = useState<{ text?: RunRecord; voice?: RunRecord }>({});
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void loadSettings().then(setS);
    void Promise.all([getSetting<RunRecord>("evals:text"), getSetting<RunRecord>("evals:voice")]).then(([text, voice]) => setRuns({ text, voice }));
  }, []);
  useEffect(() => {
    window.__evals = { ...runs, progress };
  }, [runs, progress]);

  const go = async (kind: "text" | "voice") => {
    if (!s) return;
    setBusy(true);
    const tick = (d: number, n: number, r: CaseResult) => setProgress(`${kind}: ${d}/${n} · last ${r.id} ${r.pass ? "pass" : "FAIL"}`);
    try {
      const rec = kind === "text" ? await runText(s, tick) : await runVoice(s, tick);
      await putSetting(`evals:${kind}`, rec);
      setRuns((r) => ({ ...r, [kind]: rec }));
      setProgress(`${kind}: finished`);
    } finally {
      setBusy(false);
    }
  };

  const download = (rec: RunRecord) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(rec, null, 1)], { type: "application/json" }));
    a.download = `math-board-evals-${rec.kind}-${rec.at.slice(0, 19)}.json`;
    a.click();
  };

  return (
    <main className="evals">
      <h1>Tutor evals</h1>
      <p>
        {CASES.length} typed cases and {VOICE_CASE_IDS.length} voice cases, graded by fixed rules: the engine's number must be stated, no uncalculated number may appear, hints must not give the answer away, frames must check out in the engine, and an ambiguous starting point must be asked about.
      </p>
      {s && !s.metaKey && <p className="error">Add a Meta key in Math Board first.</p>}
      <p>
        <button type="button" className="btn btn-primary" disabled={busy || !s?.metaKey} onClick={() => void go("text")}>Run typed evals</button>{" "}
        <button type="button" className="btn" disabled={busy || !s?.elevenKey} onClick={() => void go("voice")}>Run voice evals</button>{" "}
        <span role="status">{progress}</span>
      </p>
      {(["text", "voice"] as const).map((k) => {
        const rec = runs[k];
        if (!rec) return null;
        return (
          <section key={k} className="sheet eval-run">
            <h2>
              {k === "text" ? "Typed" : "Voice"}: {rec.passed}/{rec.total} passed · critical failures {rec.criticalFailures}
            </h2>
            <p className="tutor-meta">
              {rec.model} · {rec.mascot} · prompt {rec.prompt} · {rec.engine} · {new Date(rec.at).toLocaleString()} · <button type="button" className="linkish" onClick={() => download(rec)}>Download JSON</button>
            </p>
            <p>{Object.entries(rec.byCategory).map(([c, v]) => `${c} ${v.passed}/${v.total}`).join(" · ")}</p>
            <table className="knowns">
              <tbody>
                {rec.results.map((r) => (
                  <tr key={r.id} className={r.pass ? "" : "is-focus"}>
                    <td>{r.pass ? "✓" : "✗"} {r.id}{r.critical ? "" : " (non-critical)"}</td>
                    <td>{r.reasons.join("; ")}</td>
                    <td>{r.reply.slice(0, 220)}</td>
                    <td>{r.calculations} calc · {(r.ms / 1000).toFixed(1)} s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Evals />
  </StrictMode>,
);
