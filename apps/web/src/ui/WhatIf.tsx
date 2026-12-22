// Original and Trying, side by side. While a number is being tried, the board says which
// numbers the problem gives and which are tried, with the answer each way; one action goes
// back. A comparison worth keeping is kept on the problem with the user's reason, and both
// of its answers are worked out again whenever it's shown.
import type { Worked } from "../engine/protocol";
import type { KeptComparison, Known } from "../model/types";
import { amountText, backToOriginal, requestFor, trials } from "../model/whatif";
import { answerText, useWorked } from "./useWorked";

function CompareTable({ tried, answerLabel, original, trying, reveal = true }: { tried: Known[]; answerLabel: string; original: string; trying: string; reveal?: boolean }) {
  return (
    <table className="compare">
      <thead>
        <tr>
          <td />
          <th scope="col"><span className="cmp-swatch" aria-hidden="true" />Original</th>
          <th scope="col"><span className="cmp-swatch cmp-swatch-trying" aria-hidden="true" />Trying</th>
        </tr>
      </thead>
      <tbody>
        {tried.map((k) => (
          <tr key={k.id}>
            <th scope="row">{k.label}</th>
            <td>{amountText(k.original ?? "", k.unit)}</td>
            <td className="is-trying">{amountText(k.value, k.unit)}</td>
          </tr>
        ))}
        <tr className="compare-result">
          <th scope="row">{answerLabel}</th>
          <td>{reveal ? original : "?"}</td>
          <td className="is-trying">{reveal ? trying : "?"}</td>
        </tr>
      </tbody>
    </table>
  );
}

export interface WhatIfProps {
  tried: Known[];
  answerLabel: string;
  original: Worked | undefined; // the answer from the numbers the problem gives
  now: { data: Worked; stale: boolean } | undefined; // the answer from the numbers on the board
  reveal: boolean;
  kept: boolean; // this very what-if is already kept
  onBack: () => void;
  onKeep: () => void;
  onMakeOriginal: () => void;
}

export function WhatIf({ tried, answerLabel, original, now, reveal, kept, onBack, onKeep, onMakeOriginal }: WhatIfProps) {
  const ready = !!original?.ok && !!now?.data.ok && !now.stale;
  const one = tried.length === 1;
  return (
    <section className="whatif" aria-label="Trying a what-if">
      <h4>Trying a what-if</h4>
      <CompareTable tried={tried} answerLabel={answerLabel} original={answerText(original)} trying={now ? answerText(now.data) : "…"} reveal={reveal} />
      {!reveal && <p className="whatif-hint">Check my numbers to compare the answers.</p>}
      <div className="whatif-actions">
        <button type="button" className="btn" onClick={onBack} title="Put every number back to what the problem gives">
          Back to original
        </button>
        {reveal && (
          <button type="button" className="btn" onClick={onKeep} disabled={!ready || kept}>
            {kept ? "Kept ✓" : "Keep this comparison"}
          </button>
        )}
        <button
          type="button"
          className="linkish"
          onClick={onMakeOriginal}
          title={one ? `The problem's words change to say ${amountText(tried[0].value, tried[0].unit)}` : "The problem's words change to say the numbers tried"}
        >
          Make {one ? "it" : "these"} the original
        </button>
      </div>
    </section>
  );
}

function KeptCard({ problemId, c, focusNote, onNote, onRemove, onTryAgain }: { problemId: string; c: KeptComparison; focusNote: boolean; onNote: (note: string) => void; onRemove: () => void; onTryAgain: () => void }) {
  const original = useWorked(requestFor(problemId, `kept-original-${c.id}`, backToOriginal(c.knowns), c.steps));
  const trying = useWorked(requestFor(problemId, `kept-trying-${c.id}`, c.knowns, c.steps));
  const when = new Date(c.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <li className="kept-card">
      <CompareTable tried={trials(c.knowns)} answerLabel={c.steps[c.steps.length - 1]?.label ?? "Answer"} original={answerText(original)} trying={answerText(trying)} />
      <textarea
        className="kept-note"
        aria-label="Why you kept this comparison"
        placeholder="Why keep it? (optional)"
        rows={2}
        value={c.note}
        autoFocus={focusNote}
        onChange={(e) => onNote(e.target.value)}
      />
      <p className="kept-foot">
        <span>Kept {when}</span>
        <button type="button" className="linkish" onClick={onTryAgain}>Try it again</button>
        <button type="button" className="linkish" onClick={onRemove}>Remove</button>
      </p>
    </li>
  );
}

export function KeptList({ problemId, kept, justKept, onNote, onRemove, onTryAgain }: { problemId: string; kept: KeptComparison[]; justKept: string | null; onNote: (id: string, note: string) => void; onRemove: (id: string) => void; onTryAgain: (c: KeptComparison) => void }) {
  return (
    <section className="kept" aria-label="Kept comparisons">
      <h4>Kept comparisons</h4>
      <ol>
        {kept.map((c) => (
          <KeptCard
            key={c.id}
            problemId={problemId}
            c={c}
            focusNote={c.id === justKept}
            onNote={(note) => onNote(c.id, note)}
            onRemove={() => onRemove(c.id)}
            onTryAgain={() => onTryAgain(c)}
          />
        ))}
      </ol>
    </section>
  );
}
