import { useEffect, useState } from "react";
import { engine } from "../engine/client";
import { isPartial, type EngineRequest, type Worked } from "../engine/protocol";

/** Work out numbers other than the ones on screen: the original ones beside a what-if, or a
 *  kept comparison. Nothing is stored: like every number on the board, it's worked out again
 *  by the engine whenever it's shown. */
export function useWorked(request: EngineRequest | null): Worked | undefined {
  const key = request ? JSON.stringify([request.knowns, request.steps]) : "";
  const [got, setGot] = useState<{ key: string; data: Worked } | null>(null);
  useEffect(() => {
    if (!request) return;
    let live = true;
    void engine()
      .evaluate(request)
      .then((r) => {
        if (live && (r.ok || isPartial(r))) setGot({ key, data: r });
      });
    return () => {
      live = false;
    };
    // The request is rebuilt on every render; its inputs are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return got?.key === key ? got.data : undefined;
}

/** The answer as one line: the engine's own text, or what it's waiting for. */
export function answerText(w: Worked | undefined): string {
  if (!w) return "…";
  return w.ok ? w.answer.display : "waiting for a number";
}
