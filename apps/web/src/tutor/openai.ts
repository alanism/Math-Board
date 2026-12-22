// OpenAI's Responses API, which its newest models need for tools. Nothing is stored there
// (`store: false`), so each round sends the whole turn again, the model's own items included.
import { plainEffort, post, ROOM_TO_THINK, TutorError, type ChatMessage, type ChatOptions, type ChatReply, type ChatRequest, type ToolCall } from "./chat";

type Item =
  | { type: "message"; content: { type: string; text?: string; refusal?: string }[] }
  | { type: "function_call"; call_id: string; name: string; arguments: string }
  | { type: "reasoning" };

interface Response {
  model?: string;
  status?: string;
  output?: Item[];
  error?: { message?: string } | null;
}

function input(messages: ChatMessage[]): object[] {
  return messages.flatMap((m): object[] => {
    switch (m.role) {
      case "developer":
        return []; // sent as instructions
      case "user":
        return [{
          role: "user",
          content: typeof m.content === "string" ? m.content : m.content.map((c) =>
            c.type === "text" ? { type: "input_text", text: c.text } : { type: "input_image", image_url: c.image_url.url, detail: "auto" }),
        }];
      case "tool":
        return [{ type: "function_call_output", call_id: m.tool_call_id, output: m.content }];
      case "assistant":
        if (m.native) return m.native as object[];
        return [
          ...(m.content ? [{ role: "assistant", content: m.content }] : []),
          ...(m.tool_calls ?? []).map((c) => ({ type: "function_call", call_id: c.id, name: c.function.name, arguments: c.function.arguments })),
        ];
    }
  });
}

export async function respond(req: ChatRequest, o: ChatOptions): Promise<ChatReply> {
  const body = {
    model: req.model,
    instructions: req.messages.flatMap((m) => (m.role === "developer" ? [m.content] : [])).join("\n\n"),
    input: input(req.messages),
    ...(req.tools?.length ? { tools: req.tools.map((t) => ({ type: "function", ...t.function, strict: false })) } : {}),
    ...(req.reasoning_effort ? { reasoning: { effort: plainEffort(req.reasoning_effort) } } : {}),
    max_output_tokens: Math.max(req.max_completion_tokens ?? 0, ROOM_TO_THINK),
    store: false,
  };
  const r = (await post(`${o.base}/responses`, body, o)) as Response;
  if (r.status === "failed") throw new TutorError(`OpenAI: ${r.error?.message ?? "it couldn't answer."}`, 200);
  const output = r.output ?? [];
  const parts = output.flatMap((i) => (i.type === "message" ? i.content : []));
  if (parts.some((c) => c.type === "refusal")) throw new TutorError("OpenAI's model declined to answer that.", 200);
  // Cut off part way, a call may be missing some of its numbers: it isn't run.
  const calls = r.status === "incomplete" ? [] : output.flatMap((i): ToolCall[] =>
    i.type === "function_call" ? [{ id: i.call_id, type: "function", function: { name: i.name, arguments: i.arguments } }] : []);
  const text = parts.map((c) => c.text ?? "").join("");
  return {
    message: { role: "assistant", content: text || null, ...(calls.length ? { tool_calls: calls } : {}), native: output },
    finish: calls.length ? "tool_calls" : r.status === "incomplete" ? "length" : "stop",
    model: r.model ?? req.model,
  };
}
