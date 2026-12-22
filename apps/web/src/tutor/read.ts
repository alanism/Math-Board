// Reading photos and files once, into notes the user can see and correct. Later turns and the
// voice tutor work from these notes, so a misread number gets caught before it's used, the
// voice model needs no image input, and each turn stays cheap.
import type { Attachment } from "../model/types";
import type { ChatReply, ChatRequest } from "./chat";

export const READ_PROMPT = `You read a photo or a page for Math Board, an app where adults work through real problems and help their kids with homework. Write down faithfully what it shows, so someone can work from your notes without the picture.

- Copy every problem, question or line item exactly as printed, with its number, every number and unit, and any fractions or equations as written (use / for fractions, ^ for powers).
- Copy any handwritten answers and say they're handwritten.
- Say exactly how anything is marked: a red X, a circle, a check mark, points taken off, a score at the top, a teacher's comment.
- For a receipt, quote, bill, recipe or plan: list each item with its amount.
- Don't solve, correct, explain or comment. Where something can't be read, write [unreadable].

Plain text, one item per line.`;

/** Text files are already text; only photos and PDF pages need reading. */
export const needsReading = (a: Attachment) => a.kind === "image" && !a.reading;

export async function readAttachment(a: Attachment, chat: (r: ChatRequest) => Promise<ChatReply>, model: string): Promise<string> {
  if (a.kind === "text") return a.data.slice(0, 4000);
  const r = await chat({
    model,
    messages: [
      { role: "developer", content: READ_PROMPT },
      { role: "user", content: [{ type: "text", text: `"${a.name}":` }, { type: "image_url", image_url: { url: a.data } }] },
    ],
    reasoning_effort: "low",
    max_completion_tokens: 2500,
  });
  return (r.message.content ?? "").trim().slice(0, 8000) || "[nothing readable]";
}

/** What the attachments say, for the tutor's context: the user's notes win over the photos. */
export function readingsBlock(atts: Attachment[] | undefined): string | null {
  const read = (atts ?? []).filter((a) => a.kind === "text" || a.reading);
  if (!read.length) return null;
  return read
    .map((a) => `${a.kind === "text" ? "File" : "Photo"} "${a.name}"${a.kind === "image" ? " (read by the tutor; the user can correct it)" : ""}: ${JSON.stringify((a.kind === "text" ? a.data.slice(0, 4000) : a.reading) ?? "")}`)
    .join("\n");
}
