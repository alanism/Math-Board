// Tutor evals page (evals.html). Uses the keys saved in Math Board on this device.
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { getSetting, putSetting } from "../model/store";
import { loadSettings, type AiSettings } from "../tutor/keys";
import { tutorReady } from "../tutor/providers";
import { CASES, VOICE_CASE_IDS } from "./cases";
import type { CaseResult, RunRecord } from "./grade";
import { runText, runVoice } from "./run";
import { summarise } from "./grade";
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
      // evals.html?cases=homework,start runs only those categories (and doesn't replace the full record)
      const cats = new URLSearchParams(location.search).get("cases")?.split(",").map((c) => c.trim()).filter(Boolean);
      const only = kind === "text" && cats?.length ? CASES.filter((c) => cats.includes(c.category)).map((c) => c.id) : undefined;
      const rec = kind === "text" ? await runText(s, tick, only) : await runVoice(s, tick);
      if (!only) await putSetting(`evals:${kind}`, rec);
      setRuns((r) => ({ ...r, [kind]: rec }));
      setProgress(`${kind}: finished`);
    } finally {
      setBusy(false);
    }
  };

  /** Re-run only the failed typed cases (after a network blip) and merge them into the record. */
  const rerunFailed = async () => {
    const prev = runs.text;
    if (!s || !prev) return;
    const failed = prev.results.filter((r) => !r.pass).map((r) => r.id);
    if (!failed.length) return;
    setBusy(true);
    try {
      const part = await runText(s, (d, n, r) => setProgress(`re-run: ${d}/${n} · last ${r.id} ${r.pass ? "pass" : "FAIL"}`), failed);
      const merged = prev.results.map((r) => part.results.find((x) => x.id === r.id) ?? r);
      const rec = { ...summarise("text", part.model, part.mascot, part.engine || prev.engine, merged), at: part.at };
      await putSetting("evals:text", rec);
      setRuns((r) => ({ ...r, text: rec }));
      setProgress("text: finished");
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
      {s && !tutorReady(s) && <p className="error">Add a key for the tutor in Math Board first.</p>}
      <p>
        <button type="button" className="btn btn-primary" disabled={busy || !s || !tutorReady(s)} onClick={() => void go("text")}>Run typed evals</button>{" "}
        <button type="button" className="btn" disabled={busy || !s?.elevenKey} onClick={() => void go("voice")}>Run voice evals</button>{" "}
        <button type="button" className="btn" disabled={busy || !runs.text?.results.some((r) => !r.pass)} onClick={() => void rerunFailed()}>Re-run failed cases</button>{" "}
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
