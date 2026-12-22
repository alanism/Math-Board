import { describe, expect, it } from "vitest";
import { CSP } from "../vite.config";
import { PROVIDERS } from "./tutor/providers";

describe("content security policy", () => {
  const dir = (name: string) => CSP.split("; ").find((d) => d.startsWith(name + " ")) ?? "";
  it("allows no inline or eval script and no inline style", () => {
    expect(dir("script-src")).toBe("script-src 'self'");
    expect(dir("style-src")).toBe("style-src 'self'");
    expect(CSP).not.toContain("unsafe-inline");
    expect(CSP).not.toContain("unsafe-eval");
  });
  it("talks only to itself, the tutors, the voice and a model on this computer", () => {
    expect(dir("connect-src")).toBe("connect-src 'self' https://api.meta.ai https://api.anthropic.com https://api.openai.com https://generativelanguage.googleapis.com https://openrouter.ai https://*.elevenlabs.io wss://*.elevenlabs.io https://api.elevenlabs.io wss://api.elevenlabs.io http://localhost:11434 http://127.0.0.1:11434 http://localhost:1234 http://127.0.0.1:1234");
    expect(dir("object-src")).toBe("object-src 'none'");
  });
  it("lets every tutor on the list be reached", () => {
    for (const p of Object.values(PROVIDERS)) expect(dir("connect-src").split(" "), p.name).toContain(new URL(p.defaults.base).origin);
  });
});
