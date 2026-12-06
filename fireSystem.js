/**
 * Blender 3D Volumetric Fire Breath Flipbook System (2-Level Dynamic Power)
 *   - Level 0: Mouth closed -> off
 *   - Level 1: Mouth slightly open -> cute small 3D flame jet
 *   - Level 2: Mouth wide open ("menganga") -> full massive 3D flamethrower!
 */

const SHEET_COLS = 5;
const SHEET_ROWS = 4;
const SHEET_FRAMES = SHEET_COLS * SHEET_ROWS;
const SHEET_FPS = 24;

// Presets for "Banyaknya Api" (1 = Kalem, 2 = Pas [default], 3 = Besar)
export const FIRE_PRESETS = {
  1: { label: "Kalem", scaleMul: 0.8, embersPerSec: 8, maxEmbers: 18 },
  2: { label: "Pas", scaleMul: 1.0, embersPerSec: 15, maxEmbers: 30 },
  3: { label: "Besar", scaleMul: 1.25, embersPerSec: 22, maxEmbers: 40 },
};

// Presets for "Sensitivitas Mulut" with dual-level hysteresis (Lv1 small, Lv2 big)
export const MOUTH_PRESETS = {
  1: { label: "Ringan", lv1Open: 0.14, lv1Close: 0.08, lv2Open: 0.34, lv2Close: 0.25 },
  2: { label: "Normal", lv1Open: 0.18, lv1Close: 0.11, lv2Open: 0.42, lv2Close: 0.32 },
  3: { label: "Lebar", lv1Open: 0.24, lv1Close: 0.15, lv2Open: 0.52, lv2Close: 0.40 },
};

export class FireBreathSystem {
  constructor() {
    this.embers = [];
    this.emitAccumulators = new Map();
    this.faceLevels = new Map(); // per-face discrete level: 0 | 1 | 2
    this.faceJetState = new Map(); // per-face smooth power (0..1) & animation phase
    this.firePresetLevel = 2;
    this.mouthPresetLevel = 2;

    // Load Blender-rendered 3D volumetric fire flipbook
    this.sheet = new Image();
    this.sheetLoaded = false;
    this.sheet.onload = () => {
      this.sheetLoaded = true;
    };
    this.sheet.src = "./fire_sheet.webp?v=5";
  }

  setFirePreset(level) {
    this.firePresetLevel = FIRE_PRESETS[level] ? level : 2;
  }

  setMouthPreset(level) {
    this.mouthPresetLevel = MOUTH_PRESETS[level] ? level : 2;
  }

  /**
   * 2-Level hysteresis detector:
   *   0 = closed, 1 = slightly open (small flame), 2 = wide open (big flame)
   */
  updateMouthState(faceIdx, jawOpen) {
    const p = MOUTH_PRESETS[this.mouthPresetLevel];
    const prev = this.faceLevels.get(faceIdx) || 0;
    let level = prev;

    if (prev === 0) {
      if (jawOpen >= p.lv2Open) level = 2;
      else if (jawOpen >= p.lv1Open) level = 1;
    } else if (prev === 1) {
      if (jawOpen >= p.lv2Open) level = 2;
      else if (jawOpen < p.lv1Close) level = 0;
    } else {
      // prev === 2
      if (jawOpen < p.lv1Close) level = 0;
      else if (jawOpen < p.lv2Close) level = 1;
    }

    this.faceLevels.set(faceIdx, level);
    return {
      level,
      isOpen: level > 0,
      justHitLv2: level === 2 && prev < 2,
    };
  }

  /**
   * Smoothly animates 3D volumetric fire jet between Level 0, Level 1 (small), and Level 2 (big).
   */
  updateAndDrawFaceJet(ctx, faceIdx, face, level, dt) {
    let st = this.faceJetState.get(faceIdx);
    if (!st) {
      st = {
        power: 0, // 0 = off, ~0.36 = Lv1 small, 1.0 = Lv2 mega
        frameCursor: Math.random() * SHEET_FRAMES,
        swayPhase: Math.random() * Math.PI * 2,
      };
      this.faceJetState.set(faceIdx, st);
    }

    const targetPower = level === 2 ? 1.0 : level === 1 ? 0.36 : 0.0;
    const speed = targetPower > st.power ? 8.5 : 6.2;
    st.power += (targetPower - st.power) * Math.min(1, dt * speed);
    if (targetPower === 0 && st.power < 0.015) st.power = 0;

    if (st.power <= 0.01) return;

    // Slightly faster flame rush at Level 2!
    const fps = SHEET_FPS * (0.78 + 0.34 * st.power);
    st.frameCursor = (st.frameCursor + dt * fps) % SHEET_FRAMES;
    st.swayPhase += dt * (9 + 5 * st.power);

    const preset = FIRE_PRESETS[this.firePresetLevel];
    const visAlpha = Math.min(1, st.power * 2.4);

    // 1. Warm glowing core inside the mouth (scales with Lv1 vs Lv2)
    this._drawMouthGlow(ctx, face, st.power);

    // 2. Draw Blender 3D Volumetric Fire Flipbook anchored to mouth
    if (this.sheetLoaded) {
      const fw = this.sheet.naturalWidth / SHEET_COLS;
      const fh = this.sheet.naturalHeight / SHEET_ROWS;

      const idx0 = Math.floor(st.frameCursor) % SHEET_FRAMES;
      const idx1 = (idx0 + 1) % SHEET_FRAMES;
      const blend = st.frameCursor - Math.floor(st.frameCursor);

      // Clear dramatic contrast between Level 1 (cute small puff) and Level 2 (massive roaring jet!)
      const widthScale = 0.24 + 1.38 * Math.pow(st.power, 1.05);
      const heightScale = 0.18 + 1.48 * Math.pow(st.power, 1.12);

      const jetW = face.w * widthScale * preset.scaleMul;
      const jetH = face.w * (fh / fw) * heightScale * preset.scaleMul;

      const drawFrame = (frameIdx, alpha) => {
        const col = frameIdx % SHEET_COLS;
        const row = Math.floor(frameIdx / SHEET_COLS);
        const trimTop = fh * 0.07;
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
      ctx.rotate(face.angle + Math.sin(st.swayPhase) * (0.025 + 0.02 * st.power));

      // Base opaque-core volumetric 3D fire pass
      ctx.globalCompositeOperation = "source-over";
      drawFrame(idx0, visAlpha * (1 - blend * 0.45));
      drawFrame(idx1, visAlpha * blend * 0.55);

      // Luminous additive 'screen' pass (much stronger at Level 2!)
      ctx.globalCompositeOperation = "screen";
      drawFrame(idx0, visAlpha * (0.32 + 0.42 * st.power));

      ctx.restore();
    }

    // 3. Emit crisp ember streaks (very light at Lv1, lively at Lv2)
    if (level > 0) {
      this._emitEmbers(faceIdx, face, dt, preset, st.power);
    }
  }

  pruneFaces(activeCount) {
    for (const key of this.faceJetState.keys()) {
      if (key >= activeCount) {
        this.faceJetState.delete(key);
        this.faceLevels.delete(key);
        this.emitAccumulators.delete(key);
      }
    }
  }

  _drawMouthGlow(ctx, face, power) {
    const r = Math.max(14, face.mouthW * (0.45 + 0.55 * power));
    const grad = ctx.createRadialGradient(face.mouthCx, face.mouthCy, r * 0.08, face.mouthCx, face.mouthCy, r);
    grad.addColorStop(0, `rgba(254, 249, 195, ${Math.min(0.95, 0.55 + 0.4 * power)})`);
    grad.addColorStop(0.45, `rgba(251, 146, 60, ${0.32 + 0.35 * power})`);
    grad.addColorStop(1, "rgba(239, 68, 68, 0)");

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(face.mouthCx, face.mouthCy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _emitEmbers(faceIdx, face, dt, preset, power) {
    const rate = preset.embersPerSec * (0.28 + 0.85 * power);
    let acc = (this.emitAccumulators.get(faceIdx) || 0) + dt * rate;
    acc = Math.min(acc, 3);
    const speedScale = Math.max(0.7, face.w / 220) * preset.scaleMul * (0.45 + 0.65 * power);

    while (acc >= 1) {
      acc -= 1;
      if (this.embers.length >= preset.maxEmbers) {
        this.embers.shift();
      }

      const spreadX = (Math.random() - 0.5) * face.mouthW * (0.45 + 0.45 * power);
      const vx = (Math.random() - 0.5) * 185 * speedScale + Math.sin(face.angle) * 50;
      const vy = (210 + Math.random() * 240) * speedScale;

      this.embers.push({
        x: face.mouthCx + spreadX,
        y: face.mouthCy + face.mouthW * 0.2,
        vx,
        vy,
        len: (6 + Math.random() * 11) * speedScale,
        width: 1.5 + Math.random() * 1.8 * power,
        life: 0,
        maxLife: 0.26 + Math.random() * 0.28 * (0.5 + 0.5 * power),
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
      e.vx *= Math.pow(0.28, dt);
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
