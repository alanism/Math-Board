// A local stand-in for Eleven Realtime, for testing voice without a real key or microphone.
// POST /v1/convai/realtime/client_secrets (xi-api-key: test-key) → { value, expires_at }
// WS   /v1/convai/realtime, subprotocols ["realtime", "openai-insecure-api-key.<value>"]
// After about one second of audio it plays a scripted turn: the user asks, the tutor calls
// `calculate`, then answers with the engine's number and a short tone as "speech".
import { createServer } from "node:http";
import { WebSocketServer } from "ws";

const KEY = "test-key";
const SECRET = "ek_mock_secret";

// List form, as the real realtime model fills in the calculate schema.
const recipe = {
  knowns: [
    { id: "flour", label: "flour in the recipe", value: "300", unit: "g" },
    { id: "serves", label: "recipe serves", value: "4", unit: "servings" },
    { id: "want", label: "cooking for", value: "6", unit: "servings" },
  ],
  steps: [{ id: "s1", op: "scale", label: "Flour for 6", inputs: [{ role: "amount", ref: "flour" }, { role: "from_count", ref: "serves" }, { role: "to_count", ref: "want" }] }],
};

function tone(ms) {
  const n = Math.round((24000 * ms) / 1000);
  const buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 330 * i) / 24000) * 6000), i * 2);
  return buf.toString("base64");
}

export function startMockEleven(port = 8788, { sayExtra = "", calc = recipe } = {}) {
  const server = createServer((req, res) => {
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };
    if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
    if (req.headers["xi-api-key"] !== KEY) return res.writeHead(401, { ...cors, "Content-Type": "application/json" }).end(JSON.stringify({ detail: "Invalid API key" }));
    if (req.method === "GET" && req.url === "/v1/user") return res.writeHead(200, { ...cors, "Content-Type": "application/json" }).end("{}");
    if (req.method === "POST" && req.url === "/v1/convai/realtime/client_secrets") {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const body = JSON.parse(raw);
        server.lastSession = body.session;
        res.writeHead(200, { ...cors, "Content-Type": "application/json" }).end(JSON.stringify({ value: SECRET, expires_at: Math.floor(Date.now() / 1000) + 600 }));
      });
      return;
    }
    res.writeHead(404, cors).end();
  });

  const wss = new WebSocketServer({
    noServer: true,
    handleProtocols: (protocols) => (protocols.has("realtime") ? "realtime" : false),
  });
  server.on("upgrade", (req, socket, head) => {
    if (!req.url?.startsWith("/v1/convai/realtime")) return socket.destroy();
    const protocols = String(req.headers["sec-websocket-protocol"] ?? "").split(",").map((s) => s.trim());
    const authed = protocols.includes(`openai-insecure-api-key.${SECRET}`);
    wss.handleUpgrade(req, socket, head, (ws) => {
      if (!authed) return ws.close(4001, "Authentication required");
      server.connections = (server.connections ?? 0) + 1;
      let audioBytes = 0;
      let asked = false;
      const send = (e) => ws.send(JSON.stringify(e));
      send({ type: "session.created", session: { model: "eleven_realtime_v1_mini" } });
      ws.on("message", (data) => {
        const e = JSON.parse(String(data));
        if (e.type === "input_audio_buffer.append") {
          audioBytes += Buffer.from(e.audio, "base64").length;
          if (!asked && audioBytes >= 48000) {
            asked = true;
            send({ type: "input_audio_buffer.speech_started" });
            send({ type: "input_audio_buffer.speech_stopped" });
            send({ type: "conversation.item.input_audio_transcription.completed", item_id: "u1", transcript: "How much flour do I need for 6 people?" });
            send({ type: "response.created" });
            send({ type: "response.output_item.done", item: { id: "f1", type: "function_call", status: "completed", call_id: "call_1", name: "calculate", arguments: JSON.stringify(calc) } });
            send({ type: "response.done", response: { status: "completed" } });
          }
        } else if (e.type === "conversation.item.create" && e.item?.type === "function_call_output") {
          server.lastToolOutput = JSON.parse(e.item.output);
        } else if (e.type === "response.create" && server.lastToolOutput) {
          const answer = server.lastToolOutput.answer?.display ?? "something";
          const text = `Six is one and a half times four, so you need ${answer} of flour.${sayExtra}`;
          send({ type: "response.created" });
          for (const word of text.split(" ")) send({ type: "response.output_audio_transcript.delta", item_id: "a1", delta: word + " " });
          for (let i = 0; i < 5; i++) send({ type: "response.output_audio.delta", item_id: "a1", delta: tone(100) });
          send({ type: "response.output_audio_transcript.done", item_id: "a1", transcript: text });
          send({ type: "response.done", response: { status: "completed" } });
        }
      });
    });
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 8788);
  await startMockEleven(port);
  console.log(`mock Eleven Realtime on http://localhost:${port} (key: ${KEY})`);
}
