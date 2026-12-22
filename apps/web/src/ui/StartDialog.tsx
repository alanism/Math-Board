// New problem starts with what the user knows and where they want to get to: said out loud,
// typed, or shown with photos and files. The common shapes are still there, one link away.
import { useEffect, useRef, useState } from "react";
import { ACCEPT, AttachError, addAttachments, fromFile } from "../model/attach";
import type { Attachment } from "../model/types";
import { mascot as mascotOf } from "../assistant/mascots";
import type { AiSettings } from "../tutor/keys";
import { filesFrom } from "./Attachments";
import { useEdition } from "../edition/edition";

export interface StartRequest {
  text: string;
  attachments: Attachment[];
  homework: boolean;
  voice: boolean;
}

export function StartDialog({ settings, onStart, onShapes, onClose }: {
  settings: AiSettings;
  onStart: (r: StartRequest) => void;
  onShapes: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  const [text, setText] = useState("");
  const [atts, setAtts] = useState<Attachment[]>([]);
  const [homework, setHomework] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const m = mascotOf(settings.mascot);
  const edition = useEdition();
  const canType = edition.canType(settings);
  const canTalk = edition.canTalk(settings);

  const add = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    setError(null);
    const made: Attachment[] = [];
    for (const f of files) {
      try {
        made.push(...(await fromFile(f)));
      } catch (err) {
        setError(err instanceof AttachError ? err.message : `"${f.name}" couldn't be added.`);
      }
    }
    setAtts((list) => addAttachments(list, made).list);
    setBusy(false);
  };
  const go = (voice: boolean) => {
    onStart({ text: text.trim(), attachments: atts, homework, voice });
    ref.current?.close();
  };
  const something = !!text.trim() || atts.length > 0;

  return (
    <dialog
      ref={ref}
      className="picker start"
      onClose={onClose}
      aria-label="New problem"
      onPaste={(e) => {
        const files = filesFrom(e);
        if (files.length) {
          e.preventDefault();
          void add(files);
        }
      }}
      onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void add(filesFrom(e));
      }}
    >
      <h2>What's going on?</h2>
      <p className="picker-sub">Tell {m.name} what you know and where you want to get to. A rough idea is enough: {m.name} works out what you're really deciding, makes sensible guesses for what's missing, and sets it up on your board.</p>
      <textarea
        className="start-text"
        rows={5}
        value={text}
        autoFocus
        onChange={(e) => setText(e.target.value)}
        placeholder="We're repainting the kids' room this weekend and I only want to go to the store once…"
        aria-label="What's going on"
      />
      <div className="attach-row">
        <label className="btn attach-btn">
          Add a photo
          <input type="file" accept="image/*" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void add(f); }} />
        </label>
        <label className="btn attach-btn">
          Add a file
          <input type="file" accept={ACCEPT} multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void add(f); }} />
        </label>
        <span className="attach-hint">a worksheet, a graded quiz, a quote, a receipt · or paste or drop it here</span>
      </div>
      {busy && <p className="attach-busy" role="status">Adding…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {atts.length > 0 && (
        <ul className="attach-list">
          {atts.map((a) => (
            <li key={a.id}>
              <span className="attach-thumb">{a.kind === "image" ? <img src={a.data} alt="" /> : <span className="attach-doc">TXT</span>}</span>
              <span className="attach-name">{a.name}</span>
              <button type="button" className="linkish" onClick={() => setAtts((list) => list.filter((x) => x.id !== a.id))}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <label className="symbols-toggle start-homework">
        <input type="checkbox" checked={homework} onChange={(e) => setHomework(e.target.checked)} /> It's homework: a worksheet, quiz or test to help my child with
      </label>
      {!canType && !canTalk && <p className="picker-sub">{edition.id === "local" ? `Add your keys under Keys and ${m.name} will set it up with you.` : `Sign in and ${m.name} will set it up with you.`} Without that, you can still build the board yourself.</p>}
      <div className="actions">
        {canTalk && (
          <button type="button" className="btn btn-primary" onClick={() => go(true)}>🎙 Talk it through with {m.name}</button>
        )}
        <button type="button" className={`btn${canTalk ? "" : " btn-primary"}`} disabled={!something || busy} onClick={() => go(false)}>
          {canType ? `Set it up with ${m.name}` : "Start"}
        </button>
        <button type="button" className="btn" onClick={() => ref.current?.close()}>Cancel</button>
      </div>
      <p className="start-shapes">
        Or start from a common shape: <button type="button" className="linkish" onClick={() => { ref.current?.close(); onShapes(); }}>a recipe, paint, a budget, a margin…</button>
      </p>
    </dialog>
  );
}
