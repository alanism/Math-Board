import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig, type Plugin } from "vitest/config";

// Content Security Policy for the built, static app. The page may talk only to itself, the
// tutors in src/tutor/providers.ts, ElevenLabs (any regional host), and Ollama or LM Studio on this
// computer, at the ports they use. Pyodide runs in a worker, so the page itself needs no eval.
// Set MB_ALLOW_LOCAL_APIS=1 at build time to also allow localhost stand-ins for testing.
const TUTORS = "https://api.meta.ai https://api.anthropic.com https://api.openai.com https://generativelanguage.googleapis.com https://openrouter.ai";
const ON_THIS_COMPUTER = "http://localhost:11434 http://127.0.0.1:11434 http://localhost:1234 http://127.0.0.1:1234";
const VOICE = "https://*.elevenlabs.io wss://*.elevenlabs.io https://api.elevenlabs.io wss://api.elevenlabs.io";
const LOCAL = process.env.MB_ALLOW_LOCAL_APIS === "1" ? " http://localhost:* ws://localhost:*" : "";
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "worker-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${TUTORS} ${VOICE} ${ON_THIS_COMPUTER}${LOCAL}`,
  "media-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

function csp(): Plugin {
  return {
    name: "math-board-csp",
    apply: "build",
    transformIndexHtml: (html) => html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  };
}

export default defineConfig({
  base: "./",
  plugins: [
    csp(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["icon.svg", "icons/*", "py/*", "pyodide/*"],
      manifest: {
        name: "Math Board",
        short_name: "Math Board",
        description: "Put a real problem into math you can see and check.",
        start_url: ".",
        display: "standalone",
        background_color: "#d6a669",
        theme_color: "#d6a669",
        icons: [
          { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: "icons/192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "icons/512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "icons/maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,mjs,css,html,svg,woff2,wasm,zip,json,whl}", "mascots/*/*-{128,256}.png"],
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        navigateFallback: "index.html",
        clientsClaim: true, // first install controls the page at once; updates still wait for a prompt
      },
    }),
  ],
  worker: { format: "es" },
  build: { rollupOptions: { input: { main: "index.html", evals: "evals.html" } } },
  test: { environment: "node", testTimeout: 60_000 },
});
