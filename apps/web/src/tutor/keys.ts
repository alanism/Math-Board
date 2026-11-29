// Bring your own keys. They are kept on this device (IndexedDB) and sent only to
// Meta and ElevenLabs, straight from the browser. They never go into exported boards.
import { getSetting, putSetting } from "../model/store";

export type Effort = "minimal" | "low" | "medium" | "high";
export type Mode = "casual" | "thinking";

export interface AiSettings {
  metaKey: string;
  elevenKey: string;
  metaModel: string;
  effort: Effort;
  metaBase: string; // change only to test against a local stand-in
  elevenBase: string; // likewise
  voiceModel: string; // casual voice
  thinkingModel: string; // typed, Thinking mode
  thinkingVoiceModel: string; // voice, Thinking mode
  mode: Mode;
  mascot: string;
}

export const DEFAULT_SETTINGS: AiSettings = {
  metaKey: "",
  elevenKey: "",
  metaModel: "muse-spark-1.3-contributor",
  effort: "low",
  metaBase: "https://api.meta.ai/v1",
  elevenBase: "https://api.elevenlabs.io",
  voiceModel: "eleven_realtime_v1_mini",
  thinkingModel: "muse-wonder-1.0",
  thinkingVoiceModel: "eleven_realtime_v1_max",
  mode: "casual",
  mascot: "phaedra",
};

/** Casual: Muse Spark Contributor and Realtime Mini. Thinking: Muse Wonder and Realtime Max. */
export const textModel = (s: AiSettings) => (s.mode === "thinking" ? s.thinkingModel : s.metaModel);
export const voiceModel = (s: AiSettings) => (s.mode === "thinking" ? s.thinkingVoiceModel : s.voiceModel);

export const META_KEY_URL = "https://dev.meta.ai/";
export const ELEVEN_KEY_URL = "https://elevenlabs.io/app/settings/api-keys";

const KEY = "ai";

export async function loadSettings(): Promise<AiSettings> {
  try {
    const saved = (await getSetting<Partial<AiSettings> & { voice?: string }>(KEY)) ?? {};
    delete saved.voice; // older builds stored a voice name; voices now come from the mascot
    return { ...DEFAULT_SETTINGS, ...saved };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export const saveSettings = (s: AiSettings) => putSetting(KEY, s);

export type KeyCheck = { ok: true; detail: string } | { ok: false; detail: string };

/** GET /models: proves the key works and that the chosen model is available to it. */
export async function testMetaKey(s: AiSettings, fetchImpl: typeof fetch = fetch): Promise<KeyCheck> {
  if (!s.metaKey.trim()) return { ok: false, detail: "Paste a Meta key first." };
  try {
    const r = await fetchImpl(`${s.metaBase}/models`, { headers: { Authorization: `Bearer ${s.metaKey.trim()}` } });
    if (r.status === 401) return { ok: false, detail: "Meta didn't accept this key." };
    if (!r.ok) return { ok: false, detail: `Meta answered with an error (${r.status}).` };
    const body = (await r.json()) as { data?: { id: string }[] };
    const ids = (body.data ?? []).map((m) => m.id);
    if (ids.length && !ids.includes(s.metaModel)) {
      return { ok: false, detail: `The key works, but ${s.metaModel} isn't available to it.` };
    }
    return { ok: true, detail: `Works. ${s.metaModel} is ready.` };
  } catch {
    return { ok: false, detail: "Couldn't reach Meta. Check the internet connection." };
  }
}

/** GET /v1/user: proves the ElevenLabs key works. */
export async function testElevenKey(s: AiSettings, fetchImpl: typeof fetch = fetch): Promise<KeyCheck> {
  if (!s.elevenKey.trim()) return { ok: false, detail: "Paste an ElevenLabs key first." };
  try {
    const r = await fetchImpl(`${s.elevenBase}/v1/user`, { headers: { "xi-api-key": s.elevenKey.trim() } });
    if (r.status === 401) return { ok: false, detail: "ElevenLabs didn't accept this key." };
    if (!r.ok) return { ok: false, detail: `ElevenLabs answered with an error (${r.status}).` };
    return { ok: true, detail: "Works." };
  } catch {
    return { ok: false, detail: "Couldn't reach ElevenLabs. Check the internet connection." };
  }
}
