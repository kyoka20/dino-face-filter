/**
 * Blender 3D Volumetric Fire Breath Flipbook System
 * Plays a seamless 20-frame (5x4) Cycles 3D volumetric fire sprite sheet
 * anchored to each open mouth, paired with subtle streaking embers (no ugly circles).
 */

const SHEET_COLS = 5;
const SHEET_ROWS = 4;
const SHEET_FRAMES = SHEET_COLS * SHEET_ROWS;
const SHEET_FPS = 24;

// Presets for "Ukuran Api" (1 = Kalem, 2 = Pas [default], 3 = Besar)
export const FIRE_PRESETS = {
  1: { label: "Kalem", scaleMul: 0.78, embersPerSec: 8, maxEmbers: 18 },
  2: { label: "Pas", scaleMul: 1.0, embersPerSec: 14, maxEmbers: 28 },
  3: { label: "Besar", scaleMul: 1.28, embersPerSec: 20, maxEmbers: 38 },
};

// Presets for "Sensitivitas Mulut" (1 = Ringan, 2 = Normal [default], 3 = Lebar)
export const MOUTH_PRESETS = {
  1: { label: "Ringan", openAt: 0.25, closeAt: 0.15 },
  2: { label: "Normal", openAt: 0.34, closeAt: 0.22 },
  3: { label: "Lebar", openAt: 0.45, closeAt: 0.31 },
};

export class FireBreathSystem {
  constructor() {
    this.embers = [];
    this.emitAccumulators = new Map();
    this.activeMouths = new Map();
    this.faceJetState = new Map(); // per-face smooth bloom-in/out & animation phase
    this.firePresetLevel = 2;
    this.mouthPresetLevel = 2;

    // Load Blender-rendered 3D volumetric fire flipbook
    this.sheet = new Image();
    this.sheetLoaded = false;
    this.sheet.onload = () => {
      this.sheetLoaded = true;
    };
    this.sheet.src = "./fire_sheet.webp?v=3";
  }

  setFirePreset(level) {
    this.firePresetLevel = FIRE_PRESETS[level] ? level : 2;
  }

  setMouthPreset(level) {
    this.mouthPresetLevel = MOUTH_PRESETS[level] ? level : 2;
  }

  /**
   * Hysteresis check so talking/smiling doesn't flicker fire on/off.
   */
  updateMouthState(faceIdx, jawOpen) {
    const preset = MOUTH_PRESETS[this.mouthPresetLevel];
    const wasOpen = this.activeMouths.get(faceIdx) || false;
    const isOpen = wasOpen ? jawOpen > preset.closeAt : jawOpen > preset.openAt;
    this.activeMouths.set(faceIdx, isOpen);
    return { isOpen, justStarted: isOpen && !wasOpen };
  }

  /**
   * Updates per-face 3D fire jet bloom/retract & frame playback, and draws it.
   */
  updateAndDrawFaceJet(ctx, faceIdx, face, isOpen, dt) {
    let st = this.faceJetState.get(faceIdx);
    if (!st) {
      st = {
        intensity: 0,
        frameCursor: Math.random() * SHEET_FRAMES,
        swayPhase: Math.random() * Math.PI * 2,
      };
      this.faceJetState.set(faceIdx, st);
    }

    // Smooth bloom in (fast ignition) & retract out (clean shutoff)
    if (isOpen) {
      st.intensity = Math.min(1, st.intensity + dt * 7.5);
    } else {
      st.intensity = Math.max(0, st.intensity - dt * 5.8);
    }

    if (st.intensity <= 0.01) return;

    st.frameCursor = (st.frameCursor + dt * SHEET_FPS) % SHEET_FRAMES;
    st.swayPhase += dt * 11;

    const preset = FIRE_PRESETS[this.firePresetLevel];

    // 1. Warm glowing core inside the mouth
    this._drawMouthGlow(ctx, face, st.intensity);

    // 2. Draw Blender 3D Volumetric Fire Flipbook anchored to the mouth
    if (this.sheetLoaded) {
      const fw = this.sheet.naturalWidth / SHEET_COLS;
      const fh = this.sheet.naturalHeight / SHEET_ROWS;

      const idx0 = Math.floor(st.frameCursor) % SHEET_FRAMES;
      const idx1 = (idx0 + 1) % SHEET_FRAMES;
      const blend = st.frameCursor - Math.floor(st.frameCursor);

      // Scale jet naturally with face width + smooth ignition stretch
      const jetW = face.w * 1.48 * preset.scaleMul * (0.55 + 0.45 * st.intensity);
      const jetH = jetW * (fh / fw) * (0.35 + 0.65 * st.intensity);

      const drawFrame = (frameIdx, alpha) => {
        const col = frameIdx % SHEET_COLS;
        const row = Math.floor(frameIdx / SHEET_COLS);
        const trimTop = fh * 0.07; // trim flat entry stem so flame blooms straight from bright core
        ctx.globalAlpha = alpha;
        ctx.drawImage(
          this.sheet,
          col * fw,
          row * fh + trimTop,
          fw,
          fh - trimTop,
          -jetW * 0.5,
          -jetH * 0.08,
          jetW,
          jetH
        );
      };

      ctx.save();
      ctx.translate(face.mouthCx, face.mouthCy);
      ctx.rotate(face.angle + Math.sin(st.swayPhase) * 0.035);

      // Base opaque-core volumetric 3D fire pass (looks rich even on bright backgrounds)
      ctx.globalCompositeOperation = "source-over";
      drawFrame(idx0, st.intensity * (1 - blend * 0.45));
      drawFrame(idx1, st.intensity * blend * 0.55);

      // Subtle additive 'screen' pass for fiery luminous glow
      ctx.globalCompositeOperation = "screen";
      drawFrame(idx0, st.intensity * 0.55);

      ctx.restore();
    }

    // 3. Emit subtle crisp ember streaks (never round blobs!)
    if (isOpen) {
      this._emitEmbers(faceIdx, face, dt, preset);
    }
  }

  pruneFaces(activeCount) {
    for (const key of this.faceJetState.keys()) {
      if (key >= activeCount) {
        this.faceJetState.delete(key);
        this.activeMouths.delete(key);
        this.emitAccumulators.delete(key);
      }
    }
  }

  _drawMouthGlow(ctx, face, intensity) {
    const r = Math.max(20, face.mouthW * 0.8) * intensity;
    const grad = ctx.createRadialGradient(face.mouthCx, face.mouthCy, r * 0.08, face.mouthCx, face.mouthCy, r);
    grad.addColorStop(0, `rgba(254, 249, 195, ${0.9 * intensity})`);
    grad.addColorStop(0.45, `rgba(251, 146, 60, ${0.52 * intensity})`);
    grad.addColorStop(1, "rgba(239, 68, 68, 0)");

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(face.mouthCx, face.mouthCy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _emitEmbers(faceIdx, face, dt, preset) {
    let acc = (this.emitAccumulators.get(faceIdx) || 0) + dt * preset.embersPerSec;
    acc = Math.min(acc, 3);
    const speedScale = Math.max(0.75, face.w / 220) * preset.scaleMul;

    while (acc >= 1) {
      acc -= 1;
      if (this.embers.length >= preset.maxEmbers) {
        this.embers.shift();
      }

      const spreadX = (Math.random() - 0.5) * face.mouthW * 0.7;
      const vx = (Math.random() - 0.5) * 190 * speedScale + Math.sin(face.angle) * 55;
      const vy = (240 + Math.random() * 240) * speedScale;

      this.embers.push({
        x: face.mouthCx + spreadX,
        y: face.mouthCy + face.mouthW * 0.25,
        vx,
        vy,
        len: (7 + Math.random() * 11) * speedScale,
        width: 1.8 + Math.random() * 1.8,
        life: 0,
        maxLife: 0.34 + Math.random() * 0.28,
        hot: Math.random() > 0.4,
      });
    }

    this.emitAccumulators.set(faceIdx, acc);
  }

  updateEmbers(dt) {
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.life += dt;
      if (e.life >= e.maxLife) {
        this.embers.splice(i, 1);
        continue;
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.vx *= Math.pow(0.28, dt); // air drag
      e.vy *= Math.pow(0.45, dt);
    }
  }

  drawEmbers(ctx) {
    if (this.embers.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.lineCap = "round";

    for (const e of this.embers) {
      const t = e.life / e.maxLife;
      const alpha = (1 - t) * 0.95;
      const speed = Math.hypot(e.vx, e.vy) || 1;
      const dx = (e.vx / speed) * e.len * (1 - t * 0.5);
      const dy = (e.vy / speed) * e.len * (1 - t * 0.5);

      ctx.strokeStyle = e.hot
        ? `rgba(254, 240, 138, ${alpha})`
        : `rgba(251, 146, 60, ${alpha})`;
      ctx.lineWidth = e.width * (1 - t * 0.4);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x - dx, e.y - dy);
      ctx.stroke();
    }

    ctx.restore();
  }
}
