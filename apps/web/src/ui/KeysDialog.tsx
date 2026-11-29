// Paste, test, done. Keys stay on this device and are sent only to Meta and ElevenLabs.
import { useEffect, useRef, useState } from "react";
import { ELEVEN_KEY_URL, META_KEY_URL, testElevenKey, testMetaKey, type AiSettings, type Effort, type KeyCheck } from "../tutor/keys";

export function KeysDialog({ settings, onSave, onClose }: { settings: AiSettings; onSave: (s: AiSettings) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [s, setS] = useState(settings);
  const [meta, setMeta] = useState<KeyCheck | "checking" | null>(null);
  const [eleven, setEleven] = useState<KeyCheck | "checking" | null>(null);
  const [show, setShow] = useState(false);
  useEffect(() => ref.current?.showModal(), []);

  const set = (change: Partial<AiSettings>) => setS((x) => ({ ...x, ...change }));
  const check = async (which: "meta" | "eleven") => {
    if (which === "meta") {
      setMeta("checking");
      setMeta(await testMetaKey(s));
    } else {
      setEleven("checking");
      setEleven(await testElevenKey(s));
    }
  };
  const status = (c: KeyCheck | "checking" | null) =>
    c === "checking" ? <span className="pending">Checking…</span> : c ? <span className={c.ok ? "ok" : "no"}>{c.ok ? "✓ " : ""}{c.detail}</span> : null;

  return (
    <dialog ref={ref} className="picker keys" onClose={onClose} aria-label="Your keys">
      <h2>Your keys</h2>
      <p className="picker-sub">Math Board uses your own accounts. Keys stay on this device and go only to Meta and ElevenLabs. The board and the math work without them.</p>

      <section className="key-row">
        <label htmlFor="meta-key"><strong>Meta</strong> — typed tutor</label>
        <div className="key-input">
          <input id="meta-key" type={show ? "text" : "password"} autoComplete="off" spellCheck={false} value={s.metaKey} onChange={(e) => { set({ metaKey: e.target.value }); setMeta(null); }} placeholder="Paste your Meta API key" />
          <button type="button" className="btn" onClick={() => check("meta")} disabled={!s.metaKey.trim()}>Test</button>
        </div>
        <p className="key-help"><a href={META_KEY_URL} target="_blank" rel="noreferrer">Get a key</a> {status(meta)}</p>
      </section>

      <section className="key-row">
        <label htmlFor="eleven-key"><strong>ElevenLabs</strong> — voice tutor</label>
        <div className="key-input">
          <input id="eleven-key" type={show ? "text" : "password"} autoComplete="off" spellCheck={false} value={s.elevenKey} onChange={(e) => { set({ elevenKey: e.target.value }); setEleven(null); }} placeholder="Paste your ElevenLabs API key" />
          <button type="button" className="btn" onClick={() => check("eleven")} disabled={!s.elevenKey.trim()}>Test</button>
        </div>
        <p className="key-help"><a href={ELEVEN_KEY_URL} target="_blank" rel="noreferrer">Get a key</a> {status(eleven)}</p>
      </section>

      <label className="symbols-toggle"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> show keys</label>

      <details className="advanced">
        <summary>Advanced</summary>
        <label>Casual model <input value={s.metaModel} onChange={(e) => set({ metaModel: e.target.value.trim() })} /></label>
        <label>
          Thinking
          <select value={s.effort} onChange={(e) => set({ effort: e.target.value as Effort })}>
            <option value="minimal">minimal (fastest)</option>
            <option value="low">low</option>
            <option value="medium">medium</option>
            <option value="high">high (slowest)</option>
          </select>
        </label>
        <label>Meta API address <input value={s.metaBase} onChange={(e) => set({ metaBase: e.target.value.trim().replace(/\/$/, "") })} /></label>
        <label>Thinking model <input value={s.thinkingModel} onChange={(e) => set({ thinkingModel: e.target.value.trim() })} /></label>
        <label>Voice model <input value={s.voiceModel} onChange={(e) => set({ voiceModel: e.target.value.trim() })} /></label>
        <label>Thinking voice model <input value={s.thinkingVoiceModel} onChange={(e) => set({ thinkingVoiceModel: e.target.value.trim() })} /></label>
        <label>ElevenLabs address <input value={s.elevenBase} onChange={(e) => set({ elevenBase: e.target.value.trim().replace(/\/$/, "") })} /></label>
      </details>

      <div className="le-actions">
        <button type="button" className="linkish" onClick={() => { onSave({ ...s, metaKey: "", elevenKey: "" }); ref.current?.close(); }}>Remove both keys</button>
        <span>
          <button type="button" className="btn" onClick={() => ref.current?.close()}>Cancel</button>{" "}
          <button type="button" className="btn btn-primary" onClick={() => { onSave({ ...s, metaKey: s.metaKey.trim(), elevenKey: s.elevenKey.trim() }); ref.current?.close(); }}>Save</button>
        </span>
      </div>
    </dialog>
  );
}
