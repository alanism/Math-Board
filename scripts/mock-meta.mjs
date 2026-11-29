// A local stand-in for Meta's Chat Completions API, for testing the tutor without a real key.
// Speaks the same protocol (models list, tool calls, tool results, error envelope).
// Run: node scripts/mock-meta.mjs   then set Keys → Advanced → API address to http://localhost:8787/v1
// and use the key "test-key".
import { createServer } from "node:http";

const PORT = Number(process.env.PORT ?? 8787);
const KEY = "test-key";

const recipe = {
  knowns: {
    flour: { label: "flour in the recipe", value: "300", unit: "g" },
    serves: { label: "recipe serves", value: "4", unit: "servings" },
    want: { label: "cooking for", value: "6", unit: "servings" },
  },
  steps: [{ id: "s1", op: "scale", label: "Flour for 6", inputs: { amount: "flour", from_count: "serves", to_count: "want" } }],
};

const frame = {
  title: "Tiles for the bathroom wall",
  want: "boxes of tiles to buy",
  knowns: [
    { id: "wall_w", label: "wall width", value: "2.4", unit: "m" },
    { id: "wall_h", label: "tiled height", value: "1.5", unit: "m" },
    { id: "box", label: "one box covers", value: "1", unit: "m²" },
  ],
  steps: [
    { id: "area", op: "rectangle_area", label: "Wall to tile", inputs: { length: "wall_w", width: "wall_h" } },
    { id: "boxes", op: "round_up_packs", label: "Boxes to buy", inputs: { need: "area", per_pack: "box" }, params: { pack: "boxes" } },
  ],
  missing: ["price of one box"],
};

const reply = (res, status, body, headers = {}) => {
  res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", ...headers });
  res.end(JSON.stringify(body));
};
const completion = (message, finish) => ({ id: "chatcmpl-mock", object: "chat.completion", model: "muse-spark-1.3-contributor", choices: [{ index: 0, message, finish_reason: finish }] });
const toolCall = (name, args) => completion({ role: "assistant", content: null, tool_calls: [{ id: `call_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, "tool_calls");
const text = (content) => completion({ role: "assistant", content }, "stop");

createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" });
    return res.end();
  }
  if (req.headers.authorization !== `Bearer ${KEY}`) {
    return reply(res, 401, { error: { message: "Unauthorized", type: "authentication_error", param: null, code: "invalid_api_key" } });
  }
  if (req.method === "GET" && req.url === "/v1/models") {
    return reply(res, 200, { object: "list", data: [{ id: "muse-spark-1.3-contributor", object: "model", created: 0, owned_by: "meta" }, { id: "muse-spark-1.3", object: "model", created: 0, owned_by: "meta" }] });
  }
  if (req.method !== "POST" || req.url !== "/v1/chat/completions") return reply(res, 404, {});
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  const dev = body.messages.find((m) => m.role === "developer")?.content ?? "";
  const user = body.messages.find((m) => m.role === "user")?.content ?? "";
  const mode = /Mode: (\w+)/.exec(dev)?.[1] ?? "QUESTION";
  const tool = [...body.messages].reverse().find((m) => m.role === "tool");

  if (!tool) return reply(res, 200, mode === "FRAME" ? toolCall("propose_frame", frame) : toolCall("calculate", recipe));
  const result = JSON.parse(tool.content);
  if (mode === "FRAME") return reply(res, 200, text("Two steps: first the wall as a rectangle, then whole boxes, because you can't buy part of one. The price isn't given yet."));
  if (mode === "HINT") return reply(res, 200, text("Draw four servings as a row of boxes, then a row of six. How many times longer is the second row? (That gives 450 g.)"));
  const extra = /invent/i.test(user) ? " Or roughly 460 g if you like round numbers." : "";
  return reply(res, 200, text(`You need ${result.answer.display}. ${result.steps[0].say.join(" ")}${extra}`));
}).listen(PORT, () => console.log(`mock Meta API on http://localhost:${PORT}/v1 (key: ${KEY})`));
