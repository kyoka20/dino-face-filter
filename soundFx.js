/**
 * Cinematic Bass-Heavy Fire Breath Audio Engine (Mobile-Optimized Web Audio DSP)
 *
 * Engineered to sound LOUD, THICK, BASSY, and SATISFYING on BOTH:
 *  - Headphones / Desktop speakers (deep 45-100Hz sub-bass thump)
 *  - iPhone / Android phone speakers (psychoacoustic 125-260Hz punchy mid-bass
 *    + warm tube saturation harmonics + lush roaring fire & crisp crackles)
 *
 * Includes full iOS Safari unlock (audioSession="playback", silent buffer prime,
 * post-getUserMedia resume, and automatic resume on touch).
 */

export class DinoSoundFX {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.currentLevel = 0; // 0 = off, 1 = small flame, 2 = big roaring flame
    this.lastIgnitionMs = 0;

    this.masterGain = null;
    this.dryBus = null;
    this.reverbSend = null;
    this.roarBuffer = null;
    this.crackleBuffer = null;
    this.activeLoop = null;
  }

  unlock() {
    // Allow sound even if iPhone physical silent switch is ON (iOS 17+ Safari)
    try {
      if (navigator.audioSession) {
        navigator.audioSession.type = "playback";
      }
    } catch {
      // Ignore if unsupported
    }

    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this._buildMasterChain();
      this._bakeBuffers();
    }

    if (this.ctx.state !== "running") {
      this.ctx.resume().catch(() => {});
    }

    // Play 1-sample silent buffer to firmly unlock iOS Safari AudioContext
    try {
      const silent = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const src = this.ctx.createBufferSource();
      src.buffer = silent;
      src.connect(this.ctx.destination);
      src.start(0);
    } catch {
      // Ignore
    }
  }

  setEnabled(val) {
    this.enabled = val;
    if (!val) {
      this.setFireLevel(0);
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(val ? 1.0 : 0.0, this.ctx.currentTime, 0.03);
    }
  }

  _buildMasterChain() {
    const ctx = this.ctx;

    // Warm analog tube saturation (generates rich 2nd/3rd bass harmonics audible on phone speakers!)
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i * 2) / 1024 - 1;
      curve[i] = Math.tanh(x * 2.6) / Math.tanh(2.6);
    }
    shaper.curve = curve;
    shaper.oversample = "2x";

    // Psychoacoustic bass punch boost centered around 145Hz (hits hard on both phones & headphones)
    const bassBoost = ctx.createBiquadFilter();
    bassBoost.type = "peaking";
    bassBoost.frequency.value = 145;
    bassBoost.Q.value = 0.85;
    bassBoost.gain.value = 7.5;

    // Sub-bass warmth shelf below 90Hz for headphones/big speakers
    const subShelf = ctx.createBiquadFilter();
    subShelf.type = "lowshelf";
    subShelf.frequency.value = 95;
    subShelf.gain.value = 5.0;

    // Loud, thick Dynamics Compressor / Limiter
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 14;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.12;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.enabled ? 1.0 : 0.0;

    // Short warm stereo reverb for cinematic air bloom
    const convolver = ctx.createConvolver();
    convolver.buffer = this._createReverbIR(0.55, 3.4);

    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.25;

    this.dryBus = ctx.createGain();
    this.dryBus.gain.value = 1.0;

    this.dryBus.connect(bassBoost);
    this.dryBus.connect(this.reverbSend);
    this.reverbSend.connect(convolver);
    convolver.connect(bassBoost);

    bassBoost.connect(subShelf);
    subShelf.connect(shaper);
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
        lp = lp * 0.7 + w * 0.3;
        d[i] = lp;
      }
    }
    return ir;
  }

  _bakeBuffers() {
    const ctx = this.ctx;
    const sr = ctx.sampleRate;
    const dur = 2.4;
    const len = Math.floor(sr * dur);
    const fadeSamples = Math.floor(sr * 0.25);

    // 1. Thick Stereo Fire Roar Buffer (brownian rumble + rich pink flamethrower body)
    const roar = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const raw = new Float32Array(len + fadeSamples);
      let brown = 0;
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;

      for (let i = 0; i < raw.length; i++) {
        const white = Math.random() * 2 - 1;
        brown = (brown + 0.032 * white) / 1.032;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.085;
        b6 = white * 0.115926;

        const t = i / sr;
        const flutter = 0.8 + 0.2 * Math.sin(t * 18.0 + ch * 1.3) * Math.sin(t * 7.5);
        raw[i] = (brown * 4.2 + pink * 1.55) * flutter;
      }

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

    // 2. Crisp ASMR Fire Crackle Buffer
    const crackle = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = crackle.getChannelData(ch);
      for (let p = 0; p < 65; p++) {
        const start = Math.floor(Math.random() * (len - 400));
        const popLen = 35 + Math.floor(Math.random() * 130);
        const amp = 0.35 + Math.random() * 0.65;
        const freq = 2000 + Math.random() * 3800;
        for (let k = 0; k < popLen && start + k < len; k++) {
          const env = Math.exp(-k / (popLen * 0.22));
          d[start + k] += (Math.random() * 2 - 1) * Math.sin((k / sr) * freq * Math.PI * 2) * env * amp;
        }
      }
    }
    this.crackleBuffer = crackle;
  }

  /**
   * 2-Level Dynamic Fire Audio:
   *   0 = off (smooth reverberant tail)
   *   1 = mouth slightly open -> soft warm mini-flame hiss/rumble
   *   2 = mouth wide open -> MASSIVE sub-bass "FWOOM!" punch + full roaring bass fire!
   */
  setFireLevel(level) {
    if (!this.enabled || !this.ctx || !this.roarBuffer) {
      if (this.activeLoop) {
        this._stopRoarLoop();
      }
      this.currentLevel = 0;
      return;
    }

    if (level > 0 && this.ctx.state !== "running") {
      this.ctx.resume().catch(() => {});
    }

    const prev = this.currentLevel;
    if (level === prev) return;
    this.currentLevel = level;

    if (level === 0) {
      this._stopRoarLoop();
      return;
    }

    if (prev === 0) {
      // Starting from closed mouth
      if (level === 2) {
        this._triggerIgnitionPunch(1.0);
      } else {
        this._triggerIgnitionPunch(0.32);
      }
      this._startRoarLoop(level);
    } else if (level === 2 && prev === 1) {
      // Escalated from Level 1 (small) -> Level 2 (MEGA): trigger full bass FWOOM!
      this._triggerIgnitionPunch(1.0);
      this._updateRoarIntensity(2);
    } else if (level === 1 && prev === 2) {
      // Stepped down from Level 2 -> Level 1: smoothly dial roar back down
      this._updateRoarIntensity(1);
    }
  }

  _updateRoarIntensity(level) {
    if (!this.activeLoop || !this.ctx) return;
    const now = this.ctx.currentTime;
    const isLv2 = level === 2;
    this.activeLoop.roarGain.gain.setTargetAtTime(isLv2 ? 0.96 : 0.34, now, 0.07);
    this.activeLoop.roarLP.frequency.setTargetAtTime(isLv2 ? 620 : 270, now, 0.08);
    this.activeLoop.crackleGain.gain.setTargetAtTime(isLv2 ? 0.44 : 0.18, now, 0.08);
  }

  _triggerIgnitionPunch(strength = 1.0) {
    const nowMs = performance.now();
    if (nowMs - this.lastIgnitionMs < 260) return;
    this.lastIgnitionMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Layer A: Deep Sub-Bass Ignition Drop (125Hz -> 42Hz)
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = "sine";
    subOsc.frequency.setValueAtTime(125, now);
    subOsc.frequency.exponentialRampToValueAtTime(58, now + 0.11);
    subOsc.frequency.exponentialRampToValueAtTime(42, now + 0.34);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.95 * strength, now + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    subOsc.connect(subGain);
    subGain.connect(this.dryBus);
    subOsc.start(now);
    subOsc.stop(now + 0.40);

    // Layer B: Punchy Phone-Speaker Bass Harmonic ("BOOF!" 210Hz -> 92Hz)
    const midBass = ctx.createOscillator();
    const midFilter = ctx.createBiquadFilter();
    const midGain = ctx.createGain();
    midBass.type = "sawtooth";
    midBass.frequency.setValueAtTime(210, now);
    midBass.frequency.exponentialRampToValueAtTime(92, now + 0.16);

    midFilter.type = "lowpass";
    midFilter.frequency.setValueAtTime(460, now);
    midFilter.frequency.exponentialRampToValueAtTime(160, now + 0.22);

    midGain.gain.setValueAtTime(0.001, now);
    midGain.gain.linearRampToValueAtTime(0.72 * strength, now + 0.012);
    midGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    midBass.connect(midFilter);
    midFilter.connect(midGain);
    midGain.connect(this.dryBus);
    midBass.start(now);
    midBass.stop(now + 0.28);

    // Layer C: Explosive Air-Ignition "FWOOSH!" sweep
    const burst = ctx.createBufferSource();
    burst.buffer = this.roarBuffer;
    burst.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 0.75;
    bp.frequency.setValueAtTime(260, now);
    bp.frequency.exponentialRampToValueAtTime(1250, now + 0.085);
    bp.frequency.exponentialRampToValueAtTime(320, now + 0.36);

    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0.001, now);
    bGain.gain.linearRampToValueAtTime(0.88 * strength, now + 0.035);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    burst.connect(bp);
    bp.connect(bGain);
    bGain.connect(this.dryBus);
    burst.start(now, Math.random() * 1.5);
    burst.stop(now + 0.40);
  }

  _startRoarLoop(level = 2) {
    if (this.activeLoop) {
      this._stopRoarLoop();
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const offset = Math.random() * 1.5;
    const isLv2 = level === 2;

    // 1. Thick Bassy Flamethrower Roar
    const roarSrc = ctx.createBufferSource();
    roarSrc.buffer = this.roarBuffer;
    roarSrc.loop = true;

    const roarLP = ctx.createBiquadFilter();
    roarLP.type = "lowpass";
    roarLP.frequency.setValueAtTime(isLv2 ? 620 : 270, now);
    roarLP.Q.value = 1.4;

    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    lfo.type = "sine";
    lfo.frequency.value = 5.8;
    lfoDepth.gain.value = 150;
    lfo.connect(lfoDepth);
    lfoDepth.connect(roarLP.frequency);

    const roarGain = ctx.createGain();
    roarGain.gain.setValueAtTime(0.001, now);
    roarGain.gain.linearRampToValueAtTime(isLv2 ? 0.96 : 0.34, now + 0.07);

    roarSrc.connect(roarLP);
    roarLP.connect(roarGain);
    roarGain.connect(this.dryBus);

    // 2. Crisp Fire Crackles
    const crackleSrc = ctx.createBufferSource();
    crackleSrc.buffer = this.crackleBuffer;
    crackleSrc.loop = true;

    const crackleHP = ctx.createBiquadFilter();
    crackleHP.type = "highpass";
    crackleHP.frequency.value = 1800;

    const crackleGain = ctx.createGain();
    crackleGain.gain.setValueAtTime(0.001, now);
    crackleGain.gain.linearRampToValueAtTime(isLv2 ? 0.44 : 0.18, now + 0.1);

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

  _stopRoarLoop() {
    if (!this.activeLoop || !this.ctx) return;
    const loop = this.activeLoop;
    this.activeLoop = null;

    const now = this.ctx.currentTime;
    const tail = 0.28;

    try {
      loop.roarLP.frequency.cancelScheduledValues(now);
      loop.roarLP.frequency.setTargetAtTime(120, now, 0.065);

      loop.roarGain.gain.cancelScheduledValues(now);
      loop.roarGain.gain.setTargetAtTime(0.0001, now, 0.06);

      loop.crackleGain.gain.cancelScheduledValues(now);
      loop.crackleGain.gain.setTargetAtTime(0.0001, now, 0.04);

      loop.roarSrc.stop(now + tail + 0.08);
      loop.crackleSrc.stop(now + tail + 0.08);
      loop.lfo.stop(now + tail + 0.08);
    } catch {
      // Ignore
    }
  }
}
