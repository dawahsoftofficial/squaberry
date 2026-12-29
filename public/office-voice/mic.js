// Runs beside the page's own code (an audio worklet): collects the microphone into 40 ms pieces for engine/voice.js.
registerProcessor('office-mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.size = Math.round(sampleRate * 0.04); this.fresh(); }
  fresh() { this.piece = new Float32Array(this.size); this.at = 0; }
  process([input]) {
    const sound = input[0];
    if (sound) for (let i = 0; i < sound.length; i++) {
      this.piece[this.at++] = sound[i];
      if (this.at === this.size) { this.port.postMessage(this.piece, [this.piece.buffer]); this.fresh(); }
    }
    return true;
  }
});
