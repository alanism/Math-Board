// A board that arrives in the address: http://localhost:4747/#board=…
//
// The connector for coding tools makes these (packages/ucc-math/src/ucc_math/plans.py). The
// problem travels after the "#", which a browser never sends, so it stays on this computer.
// Any page can link here, so a link may only ever add: it brings a problem's words, numbers and
// plan, always as a new problem, and nothing else a file could hold.
import { parseImport } from "./store";
import { newId } from "./templates";
import type { Problem } from "./types";

const PREFIX = "#board=";
const MAX_LINK = 60_000; // characters in the address
const MAX_TEXT = 400_000; // characters once unpacked, so a small link can't grow without end
const MAX_PROBLEMS = 20;

export const isBoardLink = (hash: string) => hash.startsWith(PREFIX);

export async function readBoardLink(hash: string): Promise<Problem[]> {
  const packed = hash.slice(PREFIX.length);
  if (packed.length > MAX_LINK) throw new Error("That link is too long to be a Math Board link.");
  let text: string;
  try {
    text = await unpack(packed);
  } catch {
    // The packing has a checksum: a character lost in copying lands here, not on the board.
    throw new Error("That Math Board link is damaged. Ask for it again, or copy all of it.");
  }
  const problems = parseImport(text);
  if (!problems.length || problems.length > MAX_PROBLEMS) throw new Error("That link has no problem Math Board can add.");
  const now = Date.now();
  return problems.map((p, i) => ({
    id: newId(),
    title: p.title,
    kindId: "connector",
    issue: p.issue,
    want: p.want,
    knowns: p.knowns,
    steps: p.steps,
    rev: 1,
    hintsShown: 0,
    createdAt: now + i,
    updatedAt: now + i,
  }));
}

async function unpack(packed: string): Promise<string> {
  const bytes = Uint8Array.from(atob(packed.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    text += decoder.decode(value, { stream: true });
    if (text.length > MAX_TEXT) {
      void reader.cancel();
      throw new Error("too big");
    }
  }
}
