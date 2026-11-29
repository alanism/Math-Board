import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["icon.svg", "py/*", "pyodide/*"],
      manifest: {
        name: "Math Board",
        short_name: "Math Board",
        description: "Put a real problem into math you can see and check.",
        start_url: ".",
        display: "standalone",
        background_color: "#a8c8bb",
        theme_color: "#a8c8bb",
        icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
      },
      workbox: {
        globPatterns: ["**/*.{js,mjs,css,html,svg,woff2,wasm,zip,json,whl}"],
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        navigateFallback: "index.html",
        clientsClaim: true, // first install controls the page at once; updates still wait for a prompt
      },
    }),
  ],
  worker: { format: "es" },
  test: { environment: "node", testTimeout: 60_000 },
});
