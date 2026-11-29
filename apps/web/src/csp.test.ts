import { describe, expect, it } from "vitest";
import { CSP } from "../vite.config";

describe("content security policy", () => {
  const dir = (name: string) => CSP.split("; ").find((d) => d.startsWith(name + " ")) ?? "";
  it("allows no inline or eval script and no inline style", () => {
    expect(dir("script-src")).toBe("script-src 'self'");
    expect(dir("style-src")).toBe("style-src 'self'");
    expect(CSP).not.toContain("unsafe-inline");
    expect(CSP).not.toContain("unsafe-eval");
  });
  it("talks only to itself, Meta and ElevenLabs", () => {
    expect(dir("connect-src")).toBe("connect-src 'self' https://api.meta.ai https://*.elevenlabs.io wss://*.elevenlabs.io https://api.elevenlabs.io wss://api.elevenlabs.io");
    expect(dir("object-src")).toBe("object-src 'none'");
  });
});
