// Every step's picture, in order, on one page: the way someone checks work they didn't do
// themselves. Each step shows what it uses, and a number that came out of an earlier step wears
// that step's colour, so it can be traced back. Only the step being thought about is drawn next;
// what it comes to, and everything after it, waits until it's asked for.
import type { ReactNode } from "react";
import type { StepOut, UsedInput, Waiting } from "../engine/protocol";
import type { PlanStep } from "../model/types";
import { markDrawOn, playOnce } from "./motion";

const COLORS = ["var(--ll-sticky-yellow)", "var(--ll-sticky-green)", "var(--ll-sticky-pink)", "var(--ll-sticky-blue)", "var(--ll-sticky-orange)"];
export const stepColor = (i: number) => COLORS[i % COLORS.length];

export interface FollowProps {
  problemId: string;
  plan: PlanStep[];
  steps: StepOut[]; // what the engine worked out; a step may be missing while it waits for a number
  waiting: Map<string, Waiting>;
  waitsFor: (w: Waiting) => string;
  opened: number; // how many steps, from the first, show what they come to
  onOpen: (count: number) => void;
  picture: (step: StepOut, reveal: boolean) => ReactNode;
  pointed?: string | null; // the step being pointed at in the plan or the working
  stale?: boolean;
  explain?: boolean; // say each opened step in words here, while the working below is still covered
}

export const followId = (problemId: string, stepId: string) => `follow-${problemId}-${stepId}`;

export function FollowPicture({ problemId, plan, steps, waiting, waitsFor, opened, onOpen, picture, pointed, stale, explain }: FollowProps) {
  const many = plan.length > 1;
  const at = new Map(plan.map((s, i) => [s.id, i]));
  const shape = plan.map((s) => s.op).join(",");
  // The first step that hasn't been opened and isn't stuck is the one to think about now.
  const now = plan.findIndex((s, i) => i >= opened && !waiting.has(s.id));
  return (
    <ol className={`follow${many ? " is-many" : ""}`}>
      {plan.map((ps, i) => {
        const step = steps.find((s) => s.id === ps.id);
        const held = waiting.get(ps.id);
        const open = i < opened;
        const last = i === plan.length - 1;
        const classes = ["follow-step", i === now || (now === -1 && last) ? "is-now" : "", pointed === ps.id && many ? "is-pointed" : "", !open && i !== now ? "is-later" : ""].filter(Boolean).join(" ");
        return (
          <li key={ps.id} id={followId(problemId, ps.id)} className={classes}>
            {many && (
              <h4 className="follow-title">
                <StepNumber i={i} /> {ps.label}
              </h4>
            )}
            {held ? (
              <p className="follow-wait">Waiting for {waitsFor(held)}.</p>
            ) : step && (open || i === now) ? (
              <>
                {many && <Uses inputs={step.inputs} at={at} />}
                <div className={`draw-host${stale ? " is-stale" : ""}`} ref={playOnce(`${problemId}:picture:${i}:${shape}`, markDrawOn)}>
                  {picture(step, open)}
                </div>
                {open ? (
                  <>
                    {explain && step.say.map((line, j) => <p key={j} className="say">{line}</p>)}
                    <p className="follow-result">
                      <span className="carried" style={{ background: stepColor(i) }}>
                        {step.label}{/[?:]$/.test(step.label) ? "" : ":"} <strong className={last ? "answer" : undefined}>{step.result.display}</strong>
                      </span>
                    </p>
                    {step.check && (
                      <p className="follow-check">
                        <strong>Check it another way:</strong> {step.check}
                      </p>
                    )}
                  </>
                ) : (
                  many && (
                    <button type="button" className="btn follow-open" onClick={() => onOpen(i + 1)}>
                      Show what step {i + 1} comes to
                    </button>
                  )
                )}
              </>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function StepNumber({ i }: { i: number }) {
  return (
    <span className="follow-number" style={{ background: stepColor(i) }} aria-label={`Step ${i + 1}`}>
      {i + 1}
    </span>
  );
}

/** What the step is worked out from. A number from an earlier step says which one. */
function Uses({ inputs, at }: { inputs: UsedInput[]; at: Map<string, number> }) {
  if (!inputs.length) return null;
  return (
    <p className="follow-uses">
      uses{" "}
      {inputs.map((inp, j) => {
        const from = inp.ref === null ? undefined : at.get(inp.ref);
        return from === undefined ? (
          <span key={j} className="given">{inp.label} {inp.display}</span>
        ) : (
          <span key={j} className="carried" style={{ background: stepColor(from) }}>{inp.display} from step {from + 1}</span>
        );
      })}
    </p>
  );
}
