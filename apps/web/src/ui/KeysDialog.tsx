// Choose who tutors, paste, test, done. Keys stay on this device and are sent only to the company
// each belongs to.
import { useEffect, useRef, useState } from "react";
import { ELEVEN_KEY_URL, testElevenKey, type AiSettings, type Effort } from "../tutor/keys";
import { PROVIDERS, PROVIDER_IDS, testTutor, type KeyCheck, type ProviderId, type TutorKey } from "../tutor/providers";

const address = (v: string) => v.trim().replace(/\/$/, "");

export function KeysDialog({ settings, onSave, onClose }: { settings: AiSettings; onSave: (s: AiSettings) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [s, setS] = useState(settings);
  const [tutor, setTutor] = useState<KeyCheck | "checking" | null>(null);
  const [eleven, setEleven] = useState<KeyCheck | "checking" | null>(null);
  const [show, setShow] = useState(false);
  const asked = useRef(0); // only the newest test may answer
  useEffect(() => ref.current?.showModal(), []);

  const p = PROVIDERS[s.provider];
  const mine = s.tutors[s.provider];
  const set = (change: Partial<AiSettings>) => setS((x) => ({ ...x, ...change }));
  const forget = () => {
    asked.current++;
    setTutor(null);
  };
  const setMine = (change: Partial<TutorKey>) => {
    setS((x) => ({ ...x, tutors: { ...x.tutors, [x.provider]: { ...x.tutors[x.provider], ...change } } }));
    // The list of models still holds when only the choice of model changes.
    if ("key" in change || "base" in change) forget();
    else setTutor((c) => (c && c !== "checking" ? { ...c, ok: false, detail: "" } : c));
  };
  const checkTutor = async () => {
    const turn = ++asked.current;
    setTutor("checking");
    const r = await testTutor(s);
    if (turn === asked.current) setTutor(r);
  };
  const checkEleven = async () => {
    setEleven("checking");
    setEleven(await testElevenKey(s));
  };
  const status = (c: KeyCheck | "checking" | null) =>
    c === "checking" ? <span className="pending">Checking…</span> : c?.detail ? <span className={c.ok ? "ok" : "no"}>{c.ok ? "✓ " : ""}{c.detail}</span> : null;
  const models = tutor && tutor !== "checking" ? tutor.models : undefined;
  const save = (next: AiSettings) => {
    onSave(next);
    ref.current?.close();
  };
  const trimmed = (): AiSettings => ({
    ...s,
    elevenKey: s.elevenKey.trim(),
    tutors: Object.fromEntries(PROVIDER_IDS.map((id) => [id, { ...s.tutors[id], key: s.tutors[id].key.trim() }])) as AiSettings["tutors"],
  });
  const withoutKeys = (): AiSettings => ({
    ...s,
    elevenKey: "",
    tutors: Object.fromEntries(PROVIDER_IDS.map((id) => [id, { ...s.tutors[id], key: "" }])) as AiSettings["tutors"],
  });

  return (
    <dialog ref={ref} className="picker keys" onClose={onClose} aria-label="Your keys">
      <h2>Your keys</h2>
      <p className="picker-sub">Math Board uses your own accounts. Each key stays on this device and goes only to the company it belongs to. The board and the math work without any.</p>

      <section className="key-row">
        <label htmlFor="tutor-provider"><strong>Typed tutor</strong></label>
        <div className="key-input">
          <select id="tutor-provider" value={s.provider} onChange={(e) => { set({ provider: e.target.value as ProviderId }); forget(); }}>
            {PROVIDER_IDS.map((id) => <option key={id} value={id}>{PROVIDERS[id].name}{s.tutors[id].key ? " (key saved)" : ""}</option>)}
          </select>
          {!p.keyUrl && <button type="button" className="btn" onClick={checkTutor}>Test</button>}
        </div>
        <p className="key-help">{p.note}</p>
        {p.keyUrl ? (
          <>
            <div className="key-input">
              <input id="tutor-key" aria-label={`${p.name} API key`} type={show ? "text" : "password"} autoComplete="off" spellCheck={false} value={mine.key} onChange={(e) => setMine({ key: e.target.value })} placeholder={`Paste your ${p.name} API key`} />
              <button type="button" className="btn" onClick={checkTutor} disabled={!mine.key.trim()}>Test</button>
            </div>
            <p className="key-help"><a href={p.keyUrl} target="_blank" rel="noreferrer">Get a key</a> {status(tutor)}</p>
          </>
        ) : (
          <>
            <div className="key-input">
              <input aria-label="Model on this computer" list="tutor-models" spellCheck={false} value={mine.model} onChange={(e) => setMine({ model: e.target.value.trim() })} placeholder="Model name; press Test to list yours" />
            </div>
            <p className="key-help">{status(tutor)}</p>
          </>
        )}
        <datalist id="tutor-models">{models?.map((m) => <option key={m} value={m} />)}</datalist>
      </section>

      <section className="key-row">
        <label htmlFor="eleven-key"><strong>ElevenLabs</strong> — voice tutor</label>
        <div className="key-input">
          <input id="eleven-key" type={show ? "text" : "password"} autoComplete="off" spellCheck={false} value={s.elevenKey} onChange={(e) => { set({ elevenKey: e.target.value }); setEleven(null); }} placeholder="Paste your ElevenLabs API key" />
          <button type="button" className="btn" onClick={checkEleven} disabled={!s.elevenKey.trim()}>Test</button>
        </div>
        <p className="key-help"><a href={ELEVEN_KEY_URL} target="_blank" rel="noreferrer">Get a key</a> {status(eleven)}</p>
      </section>

      <label className="symbols-toggle"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> show keys</label>

      <details className="advanced">
        <summary>Advanced</summary>
        <label>Casual model <input list="tutor-models" value={mine.model} onChange={(e) => setMine({ model: e.target.value.trim() })} /></label>
        <label>Thinking model <input list="tutor-models" value={mine.thinkingModel} placeholder={p.keyUrl ? undefined : "the same one"} onChange={(e) => setMine({ thinkingModel: e.target.value.trim() })} /></label>
        {p.keyUrl && (
          <label>
            Thinking
            <select value={s.effort} onChange={(e) => set({ effort: e.target.value as Effort })}>
              <option value="minimal">minimal (fastest)</option>
              <option value="low">low</option>
              <option value="medium">medium</option>
              <option value="high">high (slowest)</option>
            </select>
          </label>
        )}
        <label>{p.name} address <input value={mine.base} onChange={(e) => setMine({ base: address(e.target.value) })} /></label>
        <label>Voice model <input value={s.voiceModel} onChange={(e) => set({ voiceModel: e.target.value.trim() })} /></label>
        <label>Thinking voice model <input value={s.thinkingVoiceModel} onChange={(e) => set({ thinkingVoiceModel: e.target.value.trim() })} /></label>
        <label>ElevenLabs address <input value={s.elevenBase} onChange={(e) => set({ elevenBase: address(e.target.value) })} /></label>
      </details>

      <div className="le-actions">
        <button type="button" className="linkish" onClick={() => save(withoutKeys())}>Remove all keys</button>
        <span>
          <button type="button" className="btn" onClick={() => ref.current?.close()}>Cancel</button>{" "}
          <button type="button" className="btn btn-primary" onClick={() => save(trimmed())}>Save</button>
        </span>
      </div>
    </dialog>
  );
}
