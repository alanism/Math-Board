// Turning what the user adds (a photo, a PDF, a text file) into attachments on a problem.
// Everything happens on this device: photos are shrunk to at most 1600 px a side, PDF pages are
// drawn to images with pdf.js, and text files are kept as text.
import { newId } from "./templates";
import type { Attachment } from "./types";

export const MAX_ATTACHMENTS = 12;
export const MAX_SIDE = 1600;
export const MAX_PDF_PAGES = 6;
export const MAX_TEXT = 20_000;
const TEXT_TYPES = /\.(txt|md|csv|tsv|json)$/i;

export class AttachError extends Error {}

/** Every kind of file Math Board can read, for the file picker. */
export const ACCEPT = "image/*,application/pdf,.pdf,.txt,.md,.csv,.tsv,.json,text/plain,text/csv";

export async function fromFile(file: File): Promise<Attachment[]> {
  if (file.type.startsWith("image/")) return [await fromImage(file, file.name || "Photo")];
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return await fromPdf(file);
  if (file.type.startsWith("text/") || TEXT_TYPES.test(file.name)) return [await fromText(file)];
  throw new AttachError(`Math Board reads photos, PDFs and text files. For "${file.name}", save it as a PDF or CSV first.`);
}

async function fromText(file: File): Promise<Attachment> {
  const text = (await file.text()).slice(0, MAX_TEXT);
  return { id: newId("a"), kind: "text", name: file.name.slice(0, 120), data: text, addedAt: Date.now() };
}

function scaled(w: number, h: number, max = MAX_SIDE): [number, number] {
  const k = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

function toJpeg(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL("image/jpeg", 0.85);
}

async function fromImage(blob: Blob, name: string): Promise<Attachment> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    throw new AttachError(`"${name}" isn't a picture this browser can open. A JPEG or PNG works everywhere.`);
  }
  const [w, h] = scaled(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff"; // transparent PNGs read better on white
  g.fillRect(0, 0, w, h);
  g.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return { id: newId("a"), kind: "image", name: name.slice(0, 120), data: toJpeg(canvas), addedAt: Date.now() };
}

async function fromPdf(file: File): Promise<Attachment[]> {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }); // pdf.js 6 uses no eval
  let doc;
  try {
    doc = await task.promise;
  } catch {
    throw new AttachError(`"${file.name}" couldn't be opened as a PDF.`);
  }
  const out: Attachment[] = [];
  const pages = Math.min(doc.numPages, MAX_PDF_PAGES);
  for (let n = 1; n <= pages; n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const [w] = scaled(base.width, base.height);
    const viewport = page.getViewport({ scale: w / base.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport, background: "#fff" }).promise;
    const name = doc.numPages > 1 ? `${file.name}, page ${n}` : file.name;
    out.push({ id: newId("a"), kind: "image", name: name.slice(0, 120), data: toJpeg(canvas), addedAt: Date.now() });
  }
  await task.destroy();
  return out;
}

/** Add new attachments to a list, keeping at most MAX_ATTACHMENTS. */
export function addAttachments(list: Attachment[] | undefined, more: Attachment[]): { list: Attachment[]; dropped: number } {
  const all = [...(list ?? []), ...more];
  return { list: all.slice(0, MAX_ATTACHMENTS), dropped: Math.max(0, all.length - MAX_ATTACHMENTS) };
}

const DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

/** For imports: only well-formed photos and text, within limits. */
export function sanitizeAttachments(raw: unknown): Attachment[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: Attachment[] = [];
  for (const a of raw.slice(0, MAX_ATTACHMENTS)) {
    if (!a || typeof a !== "object") continue;
    const o = a as Record<string, unknown>;
    const kind = o.kind === "image" ? "image" : o.kind === "text" ? "text" : null;
    if (!kind || typeof o.data !== "string") continue;
    if (kind === "image" && (o.data.length > 3_000_000 || !DATA_URL.test(o.data))) continue;
    out.push({
      id: typeof o.id === "string" ? o.id.slice(0, 40) : newId("a"),
      kind,
      name: typeof o.name === "string" ? o.name.slice(0, 120) : kind === "image" ? "Photo" : "Text",
      data: kind === "text" ? o.data.slice(0, MAX_TEXT) : o.data,
      reading: typeof o.reading === "string" ? o.reading.slice(0, 8000) : undefined,
      addedAt: Number(o.addedAt) || Date.now(),
    });
  }
  return out.length ? out : undefined;
}
