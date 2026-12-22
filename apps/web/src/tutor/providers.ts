// Who can be the typed tutor. Each needs the user's own key, except a model running on this
// computer. Hosts listed here must also be in the Content Security Policy (vite.config.ts).
import { chat, LOCAL_NAME, TutorError, unreachable, type ChatOptions, type ChatReply, type ChatRequest } from "./chat";
import { respond } from "./openai";
import type { AiSettings, Effort } from "./keys";

export const PROVIDER_IDS = ["meta", "claude", "openai", "gemini", "openrouter", "local"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/** What the user has set for one provider. */
export interface TutorKey {
  key: string;
  model: string; // Casual
  thinkingModel: string; // Thinking
  base: string; // change only to test against a stand-in, or for a local model's port
}

export interface Provider {
  id: ProviderId;
  name: string; // in lists: "OpenAI"
  says: string; // in sentences: "OpenAI", "the model on this computer"
  note: string; // under the choice
  keyUrl: string | null; // null: no key
  defaults: Omit<TutorKey, "key">;
}

export const PROVIDERS: Record<ProviderId, Provider> = {
  meta: {
    id: "meta", name: "Meta", says: "Meta", note: "Muse Spark for quick answers, Muse Wonder for harder math.",
    keyUrl: "https://dev.meta.ai/",
    defaults: { model: "muse-spark-1.3-contributor", thinkingModel: "muse-wonder-1.0", base: "https://api.meta.ai/v1" },
  },
  claude: {
    id: "claude", name: "Claude", says: "Claude", note: "Claude Opus for both; Thinking gives it longer to think.",
    keyUrl: "https://platform.claude.com/settings/keys",
    defaults: { model: "claude-opus-5-6", thinkingModel: "claude-opus-5-6", base: "https://api.anthropic.com" },
  },
  openai: {
    id: "openai", name: "OpenAI", says: "OpenAI", note: "GPT-6.2 Sol for quick answers, GPT-6.3 Astra for harder math.",
    keyUrl: "https://platform.openai.com/api-keys",
    defaults: { model: "gpt-6.2-sol", thinkingModel: "gpt-6.3-astra", base: "https://api.openai.com/v1" },
  },
  gemini: {
    id: "gemini", name: "Google Gemini", says: "Gemini", note: "Gemini 3.8 Flash for quick answers, Gemini 4 Argon for harder math.",
    keyUrl: "https://aistudio.google.com/apikey",
    defaults: { model: "gemini-3.8-flash", thinkingModel: "gemini-4-argon", base: "https://generativelanguage.googleapis.com/v1beta/openai" },
  },
  openrouter: {
    id: "openrouter", name: "OpenRouter", says: "OpenRouter", note: "One key for models from many companies. It picks one unless you choose.",
    keyUrl: "https://openrouter.ai/settings/keys",
    defaults: { model: "openrouter/auto", thinkingModel: "openrouter/auto", base: "https://openrouter.ai/api/v1" },
  },
  local: {
    id: "local", name: "On this computer", says: LOCAL_NAME,
    note: "Ollama or LM Studio, with no key and no internet. Choose a model that can use tools, and give it at least 16,000 tokens of context. For photos it must also read images.",
    keyUrl: null,
    defaults: { model: "", thinkingModel: "", base: "http://localhost:11434/v1" },
  },
};

export const defaultTutors = () =>
  Object.fromEntries(PROVIDER_IDS.map((id) => [id, { key: "", ...PROVIDERS[id].defaults }])) as Record<ProviderId, TutorKey>;

const current = (s: AiSettings) => ({ p: PROVIDERS[s.provider], t: s.tutors[s.provider] });

/** The typed tutor can be asked: there is a key, or a model on this computer has been chosen. */
export const tutorReady = (s: AiSettings) => (s.provider === "local" ? !!s.tutors.local.model : !!s.tutors[s.provider].key);

/** Casual and Thinking are two models, or the same one given longer to think. */
export function textModel(s: AiSettings): string {
  const { t } = current(s);
  return (s.mode === "thinking" && t.thinkingModel) || t.model;
}
export function textEffort(s: AiSettings): Effort {
  const { t } = current(s);
  const same = !t.thinkingModel || t.thinkingModel === t.model;
  return s.mode === "thinking" && same ? "high" : s.effort;
}

function options(s: AiSettings, fetchImpl?: typeof fetch): ChatOptions {
  const { p, t } = current(s);
  return {
    base: t.base,
    key: t.key.trim(),
    name: p.says,
    dialect: p.id === "meta" ? "meta" : "common",
    effort: p.id !== "local", // a local model that can't think refuses the setting
    timeoutMs: p.id === "meta" ? undefined : 240_000,
    fetchImpl,
  };
}

/** Ask the chosen tutor. */
export function askTutor(s: AiSettings, fetchImpl?: typeof fetch): (req: ChatRequest) => Promise<ChatReply> {
  const o = options(s, fetchImpl);
  if (s.provider === "claude") return async (req) => (await import("./claude")).askClaude(req, o);
  if (s.provider === "openai") return (req) => respond(req, o);
  return (req) => chat(req, o);
}

export type KeyCheck = { ok: boolean; detail: string; models?: string[] };

/** Proves the key works and that the chosen models are available to it. Costs nothing. */
export async function testTutor(s: AiSettings, fetchImpl: typeof fetch = fetch): Promise<KeyCheck> {
  const { p, t } = current(s);
  const o = options(s, fetchImpl);
  if (p.keyUrl && !o.key) return { ok: false, detail: `Paste a ${p.says} key first.` };
  let models: string[];
  try {
    if (p.id === "claude") models = await (await import("./claude")).claudeModels(o);
    else {
      // OpenRouter shows its models to anyone, so the key is asked about on its own.
      if (p.id === "openrouter") await get(`${t.base}/key`, o, fetchImpl);
      const body = (await get(`${t.base}/models`, o, fetchImpl)) as { data?: { id: string; supported_parameters?: string[] }[] | null };
      models = (body.data ?? []).filter((m) => !m.supported_parameters || m.supported_parameters.includes("tools") || m.id === "openrouter/auto").map((m) => m.id.replace(/^models\//, ""));
    }
  } catch (err) {
    return { ok: false, detail: err instanceof TutorError ? err.message : unreachable(p.says) };
  }
  if (!t.model) return { ok: false, models, detail: models.length ? `Found ${models.length} model${models.length === 1 ? "" : "s"}. Choose one.` : "It's running, but it has no models yet." };
  const missing = [t.model, t.thinkingModel].find((m) => m && models.length && !models.includes(m));
  if (missing) return { ok: false, models, detail: p.id === "local" ? `${missing} isn't on this computer.` : `The key works, but ${missing} isn't available to it.` };
  return { ok: true, models, detail: `Works. ${t.model} is ready.` };
}

async function get(url: string, o: ChatOptions, fetchImpl: typeof fetch): Promise<unknown> {
  const name = o.name!;
  const r = await fetchImpl(url, { headers: o.key ? { Authorization: `Bearer ${o.key}` } : {} });
  // Gemini calls a wrong key a bad request.
  if (r.status === 401 || r.status === 403 || (r.status === 400 && name === "Gemini")) throw new TutorError(`${name} didn't accept this key.`, r.status);
  if (!r.ok) throw new TutorError(`${name[0].toUpperCase()}${name.slice(1)} answered with an error (${r.status}).`, r.status);
  return r.json();
}
