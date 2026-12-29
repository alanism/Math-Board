// The desk the papers lie on. Chosen under Desk, saved with the other settings, and also kept
// in localStorage so the first paint already shows the right tabletop.

export type DeskId = "mat" | "blueprint" | "grid" | "bamboo" | "concrete" | "gloss";

export interface Desk {
  id: DeskId;
  name: string;
  note: string;
  theme: string; // the browser and installed-app title bar
}

export const DESKS: Desk[] = [
  { id: "mat", name: "Cutting mat", note: "Green drafting grid, as in the notebooks.", theme: "#0b7862" },
  { id: "blueprint", name: "Blueprint", note: "White lines on blue paper.", theme: "#1f4f94" },
  { id: "grid", name: "Blue grid", note: "Blue lines on white paper.", theme: "#fdfdfb" },
  { id: "bamboo", name: "Bamboo", note: "Warm honey strand bamboo.", theme: "#d6a669" },
  { id: "concrete", name: "Concrete", note: "Cool polished grey.", theme: "#b5b3ae" },
  { id: "gloss", name: "Gloss white", note: "Bright white lacquer.", theme: "#e9eaea" },
];

export const DEFAULT_DESK: DeskId = "mat";
const CACHE = "mb-desk";

export const isDesk = (v: unknown): v is DeskId => DESKS.some((d) => d.id === v);
export const desk = (id: unknown): Desk => DESKS.find((d) => d.id === id) ?? DESKS[0];

/** Put the desk on the page: the stylesheet reads data-desk on <html>. */
export function applyDesk(id: DeskId, doc: Document = document) {
  const d = desk(id);
  doc.documentElement.dataset.desk = d.id;
  doc.querySelector('meta[name="theme-color"]')?.setAttribute("content", d.theme);
  try {
    localStorage.setItem(CACHE, d.id);
  } catch {
    /* private window or blocked storage: the saved setting still applies once it loads */
  }
}

/** Before the first paint: the desk last used on this device, if any. */
export function applyCachedDesk(doc: Document = document) {
  let id: string | null = null;
  try {
    id = localStorage.getItem(CACHE);
  } catch {
    /* no storage: the cutting mat until settings load */
  }
  if (isDesk(id)) doc.documentElement.dataset.desk = id;
}
