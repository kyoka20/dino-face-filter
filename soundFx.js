/**
 * Lightweight Web Audio synthesizer for playful Dino fire-breath sound FX.
 * Requires zero external MP3/WAV files and unlocks cleanly on user tap (iOS Safari).
 */

export class DinoSoundFX {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.lastTriggerMs = 0;
    this.noiseBuffer = null;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this._createNoiseBuffer();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setEnabled(val) {
    this.enabled = val;
  }

  _createNoiseBuffer() {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 0.7;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink-ish noise for warm fire whoosh
      data[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = data[i];
      data[i] *= 2.8;
    }
    this.noiseBuffer = buffer;
  }

  /**
   * Plays a cute soft fire whoosh + mini playful dino squeak, rate-limited so it never spams.
   */
  playFireWhoosh() {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;

    const nowMs = performance.now();
    // Cooldown 450ms so rapid mouth opening doesn't spam audio
    if (nowMs - this.lastTriggerMs < 450) return;
    this.lastTriggerMs = nowMs;

    const now = this.ctx.currentTime;

    // 1. Soft fire whoosh (bandpass filtered noise)
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(1100, now + 0.14);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.45);
    filter.Q.value = 1.1;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.48);

    // 2. Cute tiny playful dino "rawr" chirp
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(490, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.22);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.11, now + 0.03);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }
}
