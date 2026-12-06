/**
 * Cinematic Bass-Heavy Fire Breath Audio Engine (Web Audio API DSP)
 *
 * Designed for rich, tactile, "eargasm" fire-breath sound on both headphones
 * and mobile speakers (iPhone / Android):
 *   1. Sub-Bass Ignition Punch ("FWOOM!"): deep 115Hz -> 42Hz pitch-drop + warm
 *      analog tube saturation so the bass hits hard even on phone speakers.
 *   2. Continuous Deep Roaring Flame Loop: stereo brownian/red rumble + resonant
 *      turbulent mid-band air jet that sustains smoothly while the mouth is open.
 *   3. Tactile Fire Crackles: organic micro-popping ember crackles (2.5-6kHz)
 *      layered into the stereo roar for ASMR-grade realism.
 *   4. Subtle Stereo Room Reverb + Master Soft-Clipper & Dynamics Compressor.
 */

export class DinoSoundFX {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.isActive = false;
    this.lastIgnitionMs = 0;

    // Master bus & pre-baked stereo buffers
    this.masterGain = null;
    this.dryBus = null;
    this.reverbSend = null;
    this.roarBuffer = null;
    this.crackleBuffer = null;

    // Currently sustaining fire loop nodes
    this.activeLoop = null;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this._buildMasterChain();
      this._bakeBuffers();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setEnabled(val) {
    this.enabled = val;
    if (!val) {
      this.setFireActive(false);
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(val ? 0.95 : 0.0, this.ctx.currentTime, 0.04);
    }
  }

  _buildMasterChain() {
    const ctx = this.ctx;

    // Warm analog tube saturation curve (adds rich 2nd/3rd bass harmonics for phone speakers)
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i * 2) / 1024 - 1;
      curve[i] = Math.tanh(x * 2.1) / Math.tanh(2.1);
    }
    shaper.curve = curve;
    shaper.oversample = "2x";

    // Low-shelf bass warmth boost (+5.5 dB below 130Hz)
    const bassShelf = ctx.createBiquadFilter();
    bassShelf.type = "lowshelf";
    bassShelf.frequency.value = 135;
    bassShelf.gain.value = 5.5;

    // Punchy Dynamics Compressor so fire feels thick & loud without ever clipping
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.14;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.enabled ? 0.95 : 0.0;

    // Stereo Convolver Reverb (short warm cavern/air bloom for cinematic tail)
    const convolver = ctx.createConvolver();
    convolver.buffer = this._createReverbIR(0.65, 3.2);

    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.24;

    this.dryBus = ctx.createGain();
    this.dryBus.gain.value = 1.0;

    this.dryBus.connect(bassShelf);
    this.dryBus.connect(this.reverbSend);
    this.reverbSend.connect(convolver);
    convolver.connect(bassShelf);

    bassShelf.connect(shaper);
    shaper.connect(comp);
    comp.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);
  }

  _createReverbIR(durationSec, decay) {
    const ctx = this.ctx;
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const ir = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        const w = (Math.random() * 2 - 1) * env;
        lp = lp * 0.72 + w * 0.28; // warm dark reverb tail
        d[i] = lp;
      }
    }
    return ir;
  }

  /**
   * Pre-bakes seamless 2.4s stereo audio buffers:
   *  - roarBuffer: deep turbulent fire rumble (layered brown + pink noise with crossfade loop)
   *  - crackleBuffer: organic fire crackles & ember pops
   */
  _bakeBuffers() {
    const ctx = this.ctx;
    const sr = ctx.sampleRate;
    const dur = 2.4;
    const len = Math.floor(sr * dur);

    // 1. Deep Stereo Fire Roar Buffer (seamless loop via circular crossfade)
    const roar = ctx.createBuffer(2, len, sr);
    const fadeSamples = Math.floor(sr * 0.25);

    for (let ch = 0; ch < 2; ch++) {
      const raw = new Float32Array(len + fadeSamples);
      let brown = 0;
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;

      for (let i = 0; i < raw.length; i++) {
        const white = Math.random() * 2 - 1;
        // Deep brownian sub-rumble
        brown = (brown + 0.025 * white) / 1.025;
        // Paul Kellet pink noise for rich mid-range flame body
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.065;
        b6 = white * 0.115926;

        // Subtle organic flame flutter modulation
        const t = i / sr;
        const flutter = 0.82 + 0.18 * Math.sin(t * 17.5 + ch * 1.4) * Math.sin(t * 7.3);
        raw[i] = (brown * 3.4 + pink * 1.15) * flutter;
      }

      // Seamless loop crossfade
      const out = roar.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        if (i < fadeSamples) {
          const w = i / fadeSamples;
          out[i] = raw[i] * w + raw[len + i] * (1 - w);
        } else {
          out[i] = raw[i];
        }
      }
    }
    this.roarBuffer = roar;

    // 2. Tactile ASMR Fire Crackle Buffer (crisp ember micro-pops)
    const crackle = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = crackle.getChannelData(ch);
      const popCount = 55;
      for (let p = 0; p < popCount; p++) {
        const start = Math.floor(Math.random() * (len - 400));
        const popLen = 35 + Math.floor(Math.random() * 140);
        const amp = 0.25 + Math.random() * 0.75;
        const freq = 2200 + Math.random() * 4200;
        for (let k = 0; k < popLen && start + k < len; k++) {
          const env = Math.exp(-k / (popLen * 0.22));
          d[start + k] += (Math.random() * 2 - 1) * Math.sin((k / sr) * freq * Math.PI * 2) * env * amp;
        }
      }
    }
    this.crackleBuffer = crackle;
  }

  /**
   * Call every frame with whether ANY face is currently breathing fire.
   * Handles:
   *  - Punchy sub-bass ignition "FWOOM!" on start (rate-limited)
   *  - Smooth continuous bassy roaring fire + crackles while mouth stays open
   *  - Lush reverberant fade-out tail when mouth closes
   */
  setFireActive(active) {
    if (!this.enabled || !this.ctx || !this.roarBuffer) {
      if (!active && this.activeLoop) {
        this._stopRoarLoop();
      }
      this.isActive = false;
      return;
    }

    if (active && !this.isActive) {
      this.isActive = true;
      this._triggerIgnitionPunch();
      this._startRoarLoop();
    } else if (!active && this.isActive) {
      this.isActive = false;
      this._stopRoarLoop();
    }
  }

  /**
   * Deep, satisfying sub-bass "FWOOM!" ignition drop + warm whoosh burst.
   */
  _triggerIgnitionPunch() {
    const nowMs = performance.now();
    if (nowMs - this.lastIgnitionMs < 320) return;
    this.lastIgnitionMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Layer A: Deep Sub-Bass Drop (118Hz -> 44Hz) for chest-thumping ignition
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = "sine";
    subOsc.frequency.setValueAtTime(118, now);
    subOsc.frequency.exponentialRampToValueAtTime(52, now + 0.12);
    subOsc.frequency.exponentialRampToValueAtTime(38, now + 0.34);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.75, now + 0.018);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    subOsc.connect(subGain);
    subGain.connect(this.dryBus);
    subOsc.start(now);
    subOsc.stop(now + 0.40);

    // Layer B: Warm Bass Harmonic Punch (triangle 155Hz -> 68Hz, audible on iPhone speakers!)
    const harmOsc = ctx.createOscillator();
    const harmFilter = ctx.createBiquadFilter();
    const harmGain = ctx.createGain();
    harmOsc.type = "triangle";
    harmOsc.frequency.setValueAtTime(160, now);
    harmOsc.frequency.exponentialRampToValueAtTime(68, now + 0.16);

    harmFilter.type = "lowpass";
    harmFilter.frequency.setValueAtTime(320, now);

    harmGain.gain.setValueAtTime(0.001, now);
    harmGain.gain.linearRampToValueAtTime(0.38, now + 0.015);
    harmGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    harmOsc.connect(harmFilter);
    harmFilter.connect(harmGain);
    harmGain.connect(this.dryBus);
    harmOsc.start(now);
    harmOsc.stop(now + 0.26);

    // Layer C: Fast Air-Ignition "WHOOSH!" sweep
    const burst = ctx.createBufferSource();
    burst.buffer = this.roarBuffer;
    burst.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 0.85;
    bp.frequency.setValueAtTime(220, now);
    bp.frequency.exponentialRampToValueAtTime(980, now + 0.09);
    bp.frequency.exponentialRampToValueAtTime(260, now + 0.36);

    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0.001, now);
    bGain.gain.linearRampToValueAtTime(0.62, now + 0.045);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    burst.connect(bp);
    bp.connect(bGain);
    bGain.connect(this.dryBus);
    burst.start(now, Math.random() * 1.5);
    burst.stop(now + 0.40);
  }

  /**
   * Starts the continuous bassy flamethrower roar + subtle crisp crackle bed.
   */
  _startRoarLoop() {
    if (this.activeLoop) {
      this._stopRoarLoop();
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const offset = Math.random() * 1.5;

    // 1. Deep Roaring Flame Body (Lowpass swept by slow organic LFO)
    const roarSrc = ctx.createBufferSource();
    roarSrc.buffer = this.roarBuffer;
    roarSrc.loop = true;

    const roarLP = ctx.createBiquadFilter();
    roarLP.type = "lowpass";
    roarLP.frequency.setValueAtTime(340, now);
    roarLP.Q.value = 1.6;

    // Organic LFO modulates roar cutoff (260Hz <-> 520Hz) so flame breathes alive!
    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    lfo.type = "sine";
    lfo.frequency.value = 5.4;
    lfoDepth.gain.value = 135;
    lfo.connect(lfoDepth);
    lfoDepth.connect(roarLP.frequency);

    const roarGain = ctx.createGain();
    roarGain.gain.setValueAtTime(0.001, now);
    roarGain.gain.linearRampToValueAtTime(0.68, now + 0.08);

    roarSrc.connect(roarLP);
    roarLP.connect(roarGain);
    roarGain.connect(this.dryBus);

    // 2. Crisp Fire Crackles Layer
    const crackleSrc = ctx.createBufferSource();
    crackleSrc.buffer = this.crackleBuffer;
    crackleSrc.loop = true;

    const crackleHP = ctx.createBiquadFilter();
    crackleHP.type = "highpass";
    crackleHP.frequency.value = 1900;

    const crackleGain = ctx.createGain();
    crackleGain.gain.setValueAtTime(0.001, now);
    crackleGain.gain.linearRampToValueAtTime(0.28, now + 0.12);

    crackleSrc.connect(crackleHP);
    crackleHP.connect(crackleGain);
    crackleGain.connect(this.dryBus);

    roarSrc.start(now, offset);
    crackleSrc.start(now, offset);
    lfo.start(now);

    this.activeLoop = {
      roarSrc,
      crackleSrc,
      lfo,
      roarGain,
      crackleGain,
      roarLP,
    };
  }

  /**
   * Smoothly sweeps down & fades out the roaring fire with a satisfying warm tail.
   */
  _stopRoarLoop() {
    if (!this.activeLoop || !this.ctx) return;
    const loop = this.activeLoop;
    this.activeLoop = null;

    const now = this.ctx.currentTime;
    const tail = 0.28;

    try {
      loop.roarLP.frequency.cancelScheduledValues(now);
      loop.roarLP.frequency.setTargetAtTime(110, now, 0.07);

      loop.roarGain.gain.cancelScheduledValues(now);
      loop.roarGain.gain.setTargetAtTime(0.0001, now, 0.065);

      loop.crackleGain.gain.cancelScheduledValues(now);
      loop.crackleGain.gain.setTargetAtTime(0.0001, now, 0.045);

      loop.roarSrc.stop(now + tail + 0.08);
      loop.crackleSrc.stop(now + tail + 0.08);
      loop.lfo.stop(now + tail + 0.08);
    } catch {
      // Ignore already-stopped nodes
    }
  }
}
