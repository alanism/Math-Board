// Browser microphone and speaker for a voice call.
// Capture: AudioWorklet at 24 kHz → Float32 frames. Playback: queued AudioBuffers, cut off at once on barge-in.
import { SAMPLE_RATE } from "./pcm";

export interface AudioIO {
  start(onFrame: (frame: Float32Array) => void): Promise<void>;
  play(samples: Float32Array): void;
  interrupt(): void;
  setMuted(muted: boolean): void;
  stop(): Promise<void>;
}

export class BrowserAudio implements AudioIO {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private nextAt = 0;
  private playing = new Set<AudioBufferSourceNode>();
  private muted = false;

  async start(onFrame: (frame: Float32Array) => void): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
    await this.ctx.audioWorklet.addModule(new URL("audio/capture-worklet.js", document.baseURI).href);
    const source = this.ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(this.ctx, "mb-capture");
    this.node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      if (!this.muted) onFrame(e.data);
    };
    source.connect(this.node);
    if (this.ctx.state === "suspended") await this.ctx.resume();
  }

  play(samples: Float32Array): void {
    const ctx = this.ctx;
    if (!ctx || samples.length === 0) return;
    const buf = ctx.createBuffer(1, samples.length, SAMPLE_RATE);
    buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const at = Math.max(ctx.currentTime + 0.02, this.nextAt);
    src.start(at);
    this.nextAt = at + buf.duration;
    this.playing.add(src);
    src.onended = () => this.playing.delete(src);
  }

  interrupt(): void {
    for (const s of this.playing) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    this.playing.clear();
    this.nextAt = 0;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    for (const t of this.stream?.getAudioTracks() ?? []) t.enabled = !muted;
  }

  /** Always releases the microphone, even if something else failed. */
  async stop(): Promise<void> {
    this.interrupt();
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.stream = null;
    this.node?.disconnect();
    this.node = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== "closed") await ctx.close().catch(() => undefined);
  }
}
