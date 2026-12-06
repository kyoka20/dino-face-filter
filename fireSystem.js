/**
 * Controlled Cartoon Fire Breath Particle System
 * Tuned with rate-limiting, delta-time emission, and particle caps
 * so it looks playful & juicy without spamming or lagging mobile devices.
 */

const TAU = Math.PI * 2;

// Presets for "Banyaknya Api" (1 = Kalem, 2 = Pas [default], 3 = Besar)
export const FIRE_PRESETS = {
  1: { label: "Kalem", puffsPerSec: 16, sparkChance: 0.25, maxParticles: 40, sizeMul: 0.85 },
  2: { label: "Pas", puffsPerSec: 26, sparkChance: 0.35, maxParticles: 65, sizeMul: 1.0 },
  3: { label: "Besar", puffsPerSec: 38, sparkChance: 0.45, maxParticles: 90, sizeMul: 1.18 },
};

// Presets for "Sensitivitas Mulut" (1 = Ringan, 2 = Normal [default], 3 = Lebar)
export const MOUTH_PRESETS = {
  1: { label: "Ringan", openAt: 0.25, closeAt: 0.15 },
  2: { label: "Normal", openAt: 0.34, closeAt: 0.22 },
  3: { label: "Lebar", openAt: 0.45, closeAt: 0.31 },
};

export class FireBreathSystem {
  constructor() {
    this.particles = [];
    this.emitAccumulators = new Map(); // per-face dt accumulator
    this.activeMouths = new Map(); // per-face hysteresis state
    this.firePresetLevel = 2;
    this.mouthPresetLevel = 2;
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
   * Emits rate-limited cartoon flame puffs & tiny star sparks from the open mouth.
   */
  emitForFace(faceIdx, face, dt) {
    const preset = FIRE_PRESETS[this.firePresetLevel];
    let acc = (this.emitAccumulators.get(faceIdx) || 0) + dt * preset.puffsPerSec;

    // Prevent huge burst after tab switch or lag spike
    acc = Math.min(acc, 4);

    const baseSize = Math.max(14, face.mouthW * 0.42) * preset.sizeMul;

    while (acc >= 1) {
      acc -= 1;

      if (this.particles.length >= preset.maxParticles * 2) {
        // Recycle oldest particle if global cap reached
        this.particles.shift();
      }

      // Main playful cartoon flame puff
      const spreadX = (Math.random() - 0.5) * face.mouthW * 0.42;
      const spreadY = (Math.random() - 0.5) * face.mouthW * 0.14;
      const speedScale = Math.max(0.7, face.w / 220);

      this.particles.push({
        kind: "flame",
        x: face.mouthCx + spreadX,
        y: face.mouthCy + spreadY,
        vx: (Math.random() - 0.5) * 95 * speedScale + Math.sin(face.angle) * 40,
        vy: (105 + Math.random() * 115) * speedScale, // bursts forward/downward playfully from mouth
        radius: baseSize * (0.68 + Math.random() * 0.42),
        life: 0,
        maxLife: 0.38 + Math.random() * 0.22,
        wobblePhase: Math.random() * TAU,
        wobbleAmp: 22 + Math.random() * 24,
      });

      // Occasional cute little sparkle/ember
      if (Math.random() < preset.sparkChance) {
        this.particles.push({
          kind: "spark",
          x: face.mouthCx + spreadX * 0.8,
          y: face.mouthCy + spreadY,
          vx: (Math.random() - 0.5) * 165 * speedScale,
          vy: (65 + Math.random() * 150) * speedScale,
          radius: Math.max(3.5, baseSize * 0.22),
          life: 0,
          maxLife: 0.42 + Math.random() * 0.24,
          rot: Math.random() * TAU,
          rotSpeed: (Math.random() - 0.5) * 8,
        });
      }
    }

    this.emitAccumulators.set(faceIdx, acc);
  }

  /**
   * Advances physics for all active particles.
   */
  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }

      if (p.kind === "flame") {
        p.x += (p.vx + Math.sin(p.wobblePhase + p.life * 14) * p.wobbleAmp) * dt;
        p.y += p.vy * dt;
        // Slight buoyancy curl upward at the tail end
        p.vy -= 140 * dt;
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy -= 90 * dt;
        p.rot += p.rotSpeed * dt;
      }
    }
  }

  /**
   * Draws a warm inner mouth glow while breathing fire.
   */
  drawMouthGlow(ctx, face) {
    const r = Math.max(18, face.mouthW * 0.65);
    const grad = ctx.createRadialGradient(face.mouthCx, face.mouthCy, r * 0.1, face.mouthCx, face.mouthCy, r);
    grad.addColorStop(0, "rgba(254, 249, 195, 0.92)");
    grad.addColorStop(0.45, "rgba(251, 146, 60, 0.55)");
    grad.addColorStop(1, "rgba(239, 68, 68, 0)");

    ctx.save();
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(face.mouthCx, face.mouthCy, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Renders all cartoon fire puffs & cute sparkles.
   */
  draw(ctx) {
    if (this.particles.length === 0) return;

    ctx.save();
    for (const p of this.particles) {
      const t = p.life / p.maxLife; // 0 -> 1
      const alpha = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;

      if (p.kind === "flame") {
        // Quick grow then smooth shrink
        const scale = t < 0.25 ? 0.55 + (t / 0.25) * 0.75 : 1.3 * (1 - (t - 0.25) * 0.85);
        const r = Math.max(2, p.radius * scale);

        const grad = ctx.createRadialGradient(p.x, p.y, r * 0.1, p.x, p.y, r);
        if (t < 0.35) {
          grad.addColorStop(0, `rgba(254, 252, 232, ${alpha})`);
          grad.addColorStop(0.45, `rgba(253, 224, 71, ${alpha * 0.95})`);
          grad.addColorStop(0.8, `rgba(249, 115, 22, ${alpha * 0.85})`);
          grad.addColorStop(1, "rgba(239, 68, 68, 0)");
        } else {
          grad.addColorStop(0, `rgba(253, 224, 71, ${alpha * 0.95})`);
          grad.addColorStop(0.5, `rgba(249, 115, 22, ${alpha * 0.85})`);
          grad.addColorStop(0.85, `rgba(239, 68, 68, ${alpha * 0.6})`);
          grad.addColorStop(1, "rgba(220, 38, 38, 0)");
        }

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, TAU);
        ctx.fill();
      } else {
        // Cute 4-point star spark
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.fillStyle = "#fef08a";
        const r = p.radius * (1 - t * 0.45);
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2;
          ctx.lineTo(Math.cos(a) * r * 1.4, Math.sin(a) * r * 1.4);
          ctx.lineTo(Math.cos(a + Math.PI / 4) * r * 0.42, Math.sin(a + Math.PI / 4) * r * 0.42);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }
}
