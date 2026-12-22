// Bring your own keys. They are kept on this device (IndexedDB) and sent only to
// the companies they belong to, straight from the browser. They never go into exported boards.
import { getSetting, putSetting } from "../model/store";
import { DEFAULT_DESK, isDesk, type DeskId } from "../model/desk";
import { defaultTutors, PROVIDER_IDS, type KeyCheck, type ProviderId, type TutorKey } from "./providers";

export type Effort = "minimal" | "low" | "medium" | "high";
export type Mode = "casual" | "thinking";

export interface AiSettings {
  provider: ProviderId; // who the typed tutor is
  tutors: Record<ProviderId, TutorKey>; // a key for each stays here when another is chosen
  elevenKey: string;
  effort: Effort;
  elevenBase: string; // change only to test against a local stand-in
  voiceModel: string; // casual voice
  thinkingVoiceModel: string; // voice, Thinking mode
  mode: Mode;
  mascot: string;
  desk: DeskId;
}

export const DEFAULT_SETTINGS: AiSettings = {
  provider: "meta",
  tutors: defaultTutors(),
  elevenKey: "",
  effort: "low",
  elevenBase: "https://api.elevenlabs.io",
  voiceModel: "eleven_realtime_v1_mini",
  thinkingVoiceModel: "eleven_realtime_v1_max",
  mode: "casual",
  mascot: "phaedra",
  desk: DEFAULT_DESK,
};

/** Casual: Realtime Mini. Thinking: Realtime Max. The typed models are in providers.ts. */
export const voiceModel = (s: AiSettings) => (s.mode === "thinking" ? s.thinkingVoiceModel : s.voiceModel);

export const ELEVEN_KEY_URL = "https://elevenlabs.io/app/settings/api-keys";

const KEY = "ai";

/** Settings as older builds saved them: one Meta key, and no other choice. */
interface OldSettings {
  voice?: string; // voices now come from the mascot
  metaKey?: string;
  metaModel?: string;
  thinkingModel?: string;
  metaBase?: string;
}

export function readSettings(saved: Partial<AiSettings> & OldSettings): AiSettings {
  const { voice: _, metaKey, metaModel, thinkingModel, metaBase, tutors: kept, ...rest } = saved;
  const tutors = defaultTutors();
  const old = { key: metaKey, model: metaModel, thinkingModel, base: metaBase };
  for (const id of PROVIDER_IDS) {
    const from: Partial<TutorKey> = kept?.[id] ?? (id === "meta" ? old : {});
    for (const k of ["key", "model", "thinkingModel", "base"] as const) if (typeof from[k] === "string") tutors[id][k] = from[k];
  }
  const merged = { ...DEFAULT_SETTINGS, ...rest, tutors };
  if (!isDesk(merged.desk)) merged.desk = DEFAULT_DESK;
  if (!PROVIDER_IDS.includes(merged.provider)) merged.provider = "meta";
  return merged;
}

export async function loadSettings(): Promise<AiSettings> {
  try {
    return readSettings((await getSetting<Partial<AiSettings> & OldSettings>(KEY)) ?? {});
  } catch {
    return readSettings({});
  }
}

export const saveSettings = (s: AiSettings) => putSetting(KEY, s);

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
