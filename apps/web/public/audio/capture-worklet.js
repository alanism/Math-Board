// Collects microphone samples into ~100 ms frames and posts them to the page.
// The AudioContext runs at 24 kHz, so the browser resamples the microphone for us.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(2400);
    this.at = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.frame[this.at++] = ch[i];
        if (this.at === this.frame.length) {
          this.port.postMessage(this.frame.slice(0));
          this.at = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor("mb-capture", Capture);
