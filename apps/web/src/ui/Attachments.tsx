// Photos and files on a problem: a worksheet, a graded quiz, a quote, a receipt. Added from the
// camera or library (iPad), a file, a paste or a drop. The companion reads each photo once into
// notes the user can see and correct; the tutor and the voice work from those notes.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ACCEPT, AttachError, addAttachments, fromFile, MAX_ATTACHMENTS } from "../model/attach";
import type { Attachment, Problem } from "../model/types";
import { mascot as mascotOf, setActivity } from "../assistant/mascots";
import { textModel, type AiSettings } from "../tutor/keys";
import { chat } from "../tutor/meta";
import { useEdition } from "../edition/edition";
import { needsReading, readAttachment } from "../tutor/read";

export type OnAttach = (fn: (list: Attachment[]) => Attachment[], undoable: boolean) => void;

/** Read every photo that hasn't been read yet; returns the readings by id. */
export async function readPending(atts: Attachment[], settings: AiSettings, onAttach: OnAttach): Promise<Record<string, string>> {
  const todo = atts.filter(needsReading);
  const out: Record<string, string> = {};
  if (!todo.length || !settings.metaKey) return out;
  setActivity("read", "working");
  try {
    await Promise.all(
      todo.map(async (a) => {
        const text = await readAttachment(a, (req) => chat(req, { base: settings.metaBase, key: settings.metaKey }), textModel(settings));
        out[a.id] = text;
        onAttach((list) => list.map((x) => (x.id === a.id ? { ...x, reading: text } : x)), false);
      }),
    );
  } finally {
    setActivity("read", null);
  }
  return out;
}

/** Files from a paste or a drop. */
export function filesFrom(e: { clipboardData?: DataTransfer | null; dataTransfer?: DataTransfer | null }): File[] {
  const dt = e.clipboardData ?? e.dataTransfer;
  return dt ? [...dt.files] : [];
}

export function Attachments({ problem: p, settings, onAttach, children }: { problem: Problem; settings: AiSettings; onAttach: OnAttach; children?: ReactNode }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const m = mascotOf(settings.mascot);
  const edition = useEdition();
  const canRead = edition.canType(settings);
  const atts = p.attachments ?? [];

  const add = async (files: File[]) => {
    if (!files.length) return;
    setError(null);
    setBusy("Adding…");
    const made: Attachment[] = [];
    for (const f of files) {
      try {
        made.push(...(await fromFile(f)));
      } catch (err) {
        setError(err instanceof AttachError ? err.message : `"${f.name}" couldn't be added.`);
      }
    }
    if (made.length) {
      const { dropped } = addAttachments(atts, made);
      onAttach((list) => addAttachments(list, made).list, true);
      if (dropped) setError(`A problem holds up to ${MAX_ATTACHMENTS} photos and pages; ${dropped} weren't added.`);
      if (canRead && made.some(needsReading)) {
        setBusy(`${m.name} is reading ${made.filter(needsReading).length === 1 ? "it" : `${made.filter(needsReading).length} pages`}…`);
        try {
          await readPending(made, settings, onAttach);
        } catch {
          setError(`${m.name} couldn't read it just now. Open it and press Read again.`);
        }
      }
    }
    setBusy(null);
  };

  const shown = atts.find((a) => a.id === view) ?? null;
  return (
    <div
      className={`attach${over ? " is-over" : ""}`}
      onPaste={(e) => {
        const files = filesFrom(e);
        if (files.length) {
          e.preventDefault();
          void add(files);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void add(filesFrom(e));
      }}
    >
      {children}
      <div className="attach-row">
        <label className="btn attach-btn">
          Add a photo
          <input type="file" accept="image/*" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void add(f); }} />
        </label>
        <label className="btn attach-btn">
          Add a file
          <input type="file" accept={ACCEPT} multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void add(f); }} />
        </label>
        <span className="attach-hint">a worksheet, a graded quiz, a quote, a receipt · or paste or drop one here</span>
      </div>
      {busy && <p className="attach-busy" role="status">{busy}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {atts.length > 0 && (
        <ul className="attach-list">
          {atts.map((a) => (
            <li key={a.id}>
              <button type="button" className="attach-thumb" onClick={() => setView(a.id)} aria-label={`Open ${a.name}`}>
                {a.kind === "image" ? <img src={a.data} alt="" /> : <span className="attach-doc">TXT</span>}
              </button>
              <span className="attach-name">{a.name}</span>
              <span className="attach-state">
                {a.kind === "text" ? "text" : a.reading ? `read by ${m.name}` : canRead ? "not read yet" : edition.typeSetup ? `${edition.typeSetup} to read it` : "photo"}
              </span>
            </li>
          ))}
        </ul>
      )}
      {shown && (
        <AttachmentView
          a={shown}
          name={m.name}
          canRead={canRead}
          onClose={() => setView(null)}
          onReading={(text) => onAttach((list) => list.map((x) => (x.id === shown.id ? { ...x, reading: text } : x)), false)}
          onReadAgain={async () => {
            setBusy(`${m.name} is reading it again…`);
            try {
              await readPending([{ ...shown, reading: undefined }], settings, onAttach);
            } catch {
              setError(`${m.name} couldn't read it just now.`);
            }
            setBusy(null);
          }}
          onRemove={() => {
            onAttach((list) => list.filter((x) => x.id !== shown.id), true);
            setView(null);
          }}
        />
      )}
    </div>
  );
}

function AttachmentView({ a, name, canRead, onClose, onReading, onReadAgain, onRemove }: {
  a: Attachment;
  name: string;
  canRead: boolean;
  onClose: () => void;
  onReading: (text: string) => void;
  onReadAgain: () => void;
  onRemove: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} className="picker attach-view" onClose={onClose} aria-label={a.name}>
      <h2>{a.name}</h2>
      <div className="attach-split">
        {a.kind === "image" ? <img src={a.data} alt={a.name} /> : <pre className="attach-text">{a.data}</pre>}
        {a.kind === "image" && (
          <label className="attach-reading">
            What {name} read <span className="attach-hint">· fix anything misread: the tutor works from this</span>
            <textarea value={a.reading ?? ""} rows={14} placeholder={canRead ? `${name} hasn't read this yet.` : "Add a Meta key and it will be read."} onChange={(e) => onReading(e.target.value)} />
          </label>
        )}
      </div>
      <div className="actions">
        {a.kind === "image" && canRead && <button type="button" className="btn" onClick={() => { onReadAgain(); ref.current?.close(); }}>Read again</button>}
        <button type="button" className="btn" onClick={onRemove}>Remove</button>
        <button type="button" className="btn btn-primary" onClick={() => ref.current?.close()}>Done</button>
      </div>
    </dialog>
  );
}
