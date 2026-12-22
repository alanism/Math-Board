// Results from a UCC assessment: bring in the file, see what was missed, open a question on the
// board. The file stays on this device, and nothing goes back to the test.
import { useEffect, useRef, useState } from "react";
import { ASSESSMENT_URL, missedBecause, readResults, type Sitting } from "../model/results";
import type { FromTest } from "../model/types";

export interface ResultsDialogProps {
  sittings: Sitting[];
  onBoard: (q: FromTest) => string; // "", or how far practice on it has got
  onAdd: (s: Sitting) => void;
  onRemove: (id: string) => void;
  onOpen: (q: FromTest) => void;
  onClose: () => void;
}

export function ResultsDialog({ sittings, onBoard, onAdd, onRemove, onOpen, onClose }: ResultsDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const read = async (file: File) => {
    try {
      onAdd(readResults(await file.text()));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <dialog ref={ref} className="picker results" onClose={onClose} aria-label="Test results">
      <h2>Test results</h2>
      <p className="picker-sub">
        Take a <a href={ASSESSMENT_URL} target="_blank" rel="noreferrer">UCC math assessment</a>, export the results, and bring the file here. Every missed question can be opened on the board with its picture. Practice here never changes a score.
      </p>
      <label className="btn btn-primary">
        Bring in a results file
        <input
          type="file"
          accept="application/json,text/plain,.json,.txt"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void read(f);
          }}
        />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      {sittings.map((s) => (
        <section key={s.id}>
          <h3>{s.test}</h3>
          <p className="picker-sub">
            {s.takenAt ? `${new Date(s.takenAt).toLocaleDateString(undefined, { dateStyle: "medium" })} · ` : ""}
            {s.correct} of {s.total} right ·{" "}
            <button type="button" className="linkish" onClick={() => onRemove(s.id)}>remove from this list</button>
          </p>
          {s.missed.length ? (
            <ul className="missed">
              {s.missed.map((q) => (
                <li key={q.id}>
                  <button type="button" className="frame-card" onClick={() => { onOpen(q); ref.current?.close(); }}>
                    <strong>{q.question}</strong>
                    <small>
                      {[q.grade !== undefined ? (q.grade === 0 ? "kindergarten" : `grade ${q.grade}`) : "", q.standard, missedBecause(q), onBoard(q)].filter(Boolean).join(" · ")}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>Nothing missed.</p>
          )}
        </section>
      ))}
      <button type="button" className="btn" onClick={() => ref.current?.close()}>Close</button>
    </dialog>
  );
}
