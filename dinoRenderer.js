/**
 * Cute Bright-Green Plush Dino Costume Renderer
 * Renders a playful, vibrant green dinosaur hood around each tracked face
 * using MediaPipe FaceLandmarker landmarks.
 */

const TAU = Math.PI * 2;

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpAngle(a, b, t) {
  let diff = b - a;
  while (diff < -Math.PI) diff += TAU;
  while (diff > Math.PI) diff -= TAU;
  return a + diff * t;
}

export class DinoRenderer {
  constructor() {
    // Per-face smoothed transform state for buttery-smooth tracking
    this.smoothStates = new Map();
  }

  /**
   * Computes smoothed face geometry from 478 MediaPipe landmarks
   * mapped into canvas pixel coordinates.
   */
  updateFaceState(faceIdx, landmarks, mapPoint, jawOpen, dt) {
    const forehead = mapPoint(landmarks[10]);
    const chin = mapPoint(landmarks[152]);
    const leftCheek = mapPoint(landmarks[234]);
    const rightCheek = mapPoint(landmarks[454]);
    const leftEye = mapPoint(landmarks[33]);
    const rightEye = mapPoint(landmarks[263]);
    const upperLip = mapPoint(landmarks[13]);
    const lowerLip = mapPoint(landmarks[14]);
    const mouthLeft = mapPoint(landmarks[61]);
    const mouthRight = mapPoint(landmarks[291]);

    // Ensure left/right ordering is consistent even when mirrored
    const eyeLeft = leftEye.x < rightEye.x ? leftEye : rightEye;
    const eyeRight = leftEye.x < rightEye.x ? rightEye : leftEye;

    const rawCx = (forehead.x + chin.x + leftCheek.x + rightCheek.x) * 0.25;
    const rawCy = (forehead.y + chin.y) * 0.5;
    const rawW = Math.hypot(rightCheek.x - leftCheek.x, rightCheek.y - leftCheek.y);
    const rawH = Math.hypot(chin.x - forehead.x, chin.y - forehead.y);
    const rawAngle = Math.atan2(eyeRight.y - eyeLeft.y, eyeRight.x - eyeLeft.x);

    const mouthCx = (upperLip.x + lowerLip.x) * 0.5;
    const mouthCy = (upperLip.y + lowerLip.y) * 0.5;
    const mouthW = Math.hypot(mouthRight.x - mouthLeft.x, mouthRight.y - mouthLeft.y);
    const lipGap = Math.hypot(lowerLip.x - upperLip.x, lowerLip.y - upperLip.y);
    const fallbackJaw = Math.min(1, (lipGap / Math.max(1, rawH)) * 4.2);
    const effectiveJaw = Math.max(jawOpen, fallbackJaw * 0.85);

    const prev = this.smoothStates.get(faceIdx);
    const smoothFactor = 1 - Math.exp(-18 * dt); // frame-rate independent smoothing

    if (!prev) {
      const init = {
        cx: rawCx,
        cy: rawCy,
        w: rawW,
        h: rawH,
        angle: rawAngle,
        mouthCx,
        mouthCy,
        mouthW,
        jaw: effectiveJaw,
        bounce: 0,
      };
      this.smoothStates.set(faceIdx, init);
      return init;
    }

    prev.cx = lerp(prev.cx, rawCx, smoothFactor);
    prev.cy = lerp(prev.cy, rawCy, smoothFactor);
    prev.w = lerp(prev.w, rawW, smoothFactor);
    prev.h = lerp(prev.h, rawH, smoothFactor);
    prev.angle = lerpAngle(prev.angle, rawAngle, smoothFactor);
    prev.mouthCx = lerp(prev.mouthCx, mouthCx, Math.min(1, smoothFactor * 1.2));
    prev.mouthCy = lerp(prev.mouthCy, mouthCy, Math.min(1, smoothFactor * 1.2));
    prev.mouthW = lerp(prev.mouthW, mouthW, smoothFactor);
    prev.jaw = lerp(prev.jaw, effectiveJaw, Math.min(1, smoothFactor * 1.3));
    return prev;
  }

  pruneFaces(activeCount) {
    for (const key of this.smoothStates.keys()) {
      if (key >= activeCount) {
        this.smoothStates.delete(key);
      }
    }
  }

  /**
   * Draws the cute bright-green plush Dino costume hood framing the face.
   */
  drawDinoCostume(ctx, face, isBreathingFire, timeSec) {
    const { cx, cy, w, h, angle, jaw } = face;
    const scale = Math.max(w, h * 0.82);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    // Subtle playful wiggle when breathing fire
    const excite = isBreathingFire ? 1 : Math.min(1, jaw * 1.4);
    const wiggle = Math.sin(timeSec * (isBreathingFire ? 18 : 4.5)) * (isBreathingFire ? 0.025 : 0.008);
    ctx.rotate(wiggle);

    // Dimensions relative to tracked face
    const outerRx = w * 0.9;
    const outerRy = h * 0.92;
    const hoodOffsetY = -h * 0.14; // taller cute dino head above forehead

    const cutoutRx = w * 0.56;
    const cutoutRy = h * 0.56;
    const cutoutOffsetY = h * 0.03;

    // 1. Back / Top Cute Yellow Dino Spikes (crest)
    this._drawSpikes(ctx, outerRx, outerRy, hoodOffsetY, scale, timeSec, isBreathingFire);

    // 2. Cute Tiny Dino Paws / Chin Collar below chin
    this._drawChinPaws(ctx, w, h, scale, timeSec, isBreathingFire);

    // 3. Main Bright Green Plush Hood with transparent face cutout (evenodd)
    ctx.save();
    ctx.beginPath();
    this._traceOuterHoodPath(ctx, outerRx, outerRy, hoodOffsetY);
    this._traceCutoutPath(ctx, cutoutRx, cutoutRy, cutoutOffsetY);

    const hoodGrad = ctx.createRadialGradient(
      -outerRx * 0.25,
      hoodOffsetY - outerRy * 0.45,
      scale * 0.12,
      0,
      hoodOffsetY,
      outerRy * 1.25
    );
    hoodGrad.addColorStop(0, "#bbf7d0"); // bright mint highlight
    hoodGrad.addColorStop(0.28, "#4ade80"); // vibrant bright lime-green
    hoodGrad.addColorStop(0.72, "#22c55e"); // lush playful green
    hoodGrad.addColorStop(1, "#16a34a"); // rich emerald edge

    ctx.fillStyle = hoodGrad;
    ctx.fill("evenodd");

    // Clip to hood ring to paint cute spots, shading & plush highlights inside hood only
    ctx.clip("evenodd");
    this._drawHoodSpotsAndHighlights(ctx, outerRx, outerRy, hoodOffsetY, scale);
    ctx.restore();

    // 4. Crisp Cartoon Outlines for outer hood & inner plush rim
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Outer hood outline
    ctx.beginPath();
    this._traceOuterHoodPath(ctx, outerRx, outerRy, hoodOffsetY);
    ctx.lineWidth = Math.max(3, scale * 0.032);
    ctx.strokeStyle = "#14532d";
    ctx.stroke();

    // Inner rim plush puff outline (soft lighter inner trim + dark outline)
    ctx.beginPath();
    this._traceCutoutPath(ctx, cutoutRx, cutoutRy, cutoutOffsetY);
    ctx.lineWidth = Math.max(4, scale * 0.042);
    ctx.strokeStyle = "#86efac";
    ctx.stroke();

    ctx.beginPath();
    this._traceCutoutPath(ctx, cutoutRx, cutoutRy, cutoutOffsetY);
    ctx.lineWidth = Math.max(2, scale * 0.02);
    ctx.strokeStyle = "#15803d";
    ctx.stroke();

    // 5. Cute Plush Rounded Teeth peeking gently along top rim of face cutout
    this._drawCuteRimTeeth(ctx, cutoutRx, cutoutRy, cutoutOffsetY, scale);

    // 6. Big Playful Cartoon Dino Eyes & Nostrils on top of the hood
    this._drawHoodFaceFeatures(ctx, outerRx, outerRy, hoodOffsetY, cutoutRy, cutoutOffsetY, scale, excite, isBreathingFire);

    // 7. Rosy Pink Plush Cheeks on left & right sides of the dino hood
    this._drawHoodBlush(ctx, outerRx, cutoutRx, cutoutOffsetY, scale, isBreathingFire);

    ctx.restore();
  }

  _traceOuterHoodPath(ctx, rx, ry, oy) {
    // Slightly chubby pear/plush dino head silhouette
    ctx.moveTo(0, oy - ry * 1.02);
    ctx.bezierCurveTo(
      rx * 0.72, oy - ry * 1.04,
      rx * 1.08, oy - ry * 0.35,
      rx * 1.02, oy + ry * 0.3
    );
    ctx.bezierCurveTo(
      rx * 0.96, oy + ry * 0.84,
      rx * 0.48, oy + ry * 1.02,
      0, oy + ry * 0.99
    );
    ctx.bezierCurveTo(
      -rx * 0.48, oy + ry * 1.02,
      -rx * 0.96, oy + ry * 0.84,
      -rx * 1.02, oy + ry * 0.3
    );
    ctx.bezierCurveTo(
      -rx * 1.08, oy - ry * 0.35,
      -rx * 0.72, oy - ry * 1.04,
      0, oy - ry * 1.02
    );
    ctx.closePath();
  }

  _traceCutoutPath(ctx, rx, ry, oy) {
    ctx.ellipse(0, oy, rx, ry, 0, 0, TAU);
  }

  _drawSpikes(ctx, rx, ry, oy, scale, timeSec, isBreathingFire) {
    // 5 plump rounded yellow-orange cute dorsal spikes around upper hood
    const spikeConfigs = [
      { angle: -Math.PI * 0.84, size: 0.24, tilt: -0.35 },
      { angle: -Math.PI * 0.67, size: 0.29, tilt: -0.18 },
      { angle: -Math.PI * 0.5, size: 0.34, tilt: 0 },
      { angle: -Math.PI * 0.33, size: 0.29, tilt: 0.18 },
      { angle: -Math.PI * 0.16, size: 0.24, tilt: 0.35 },
    ];

    for (let i = 0; i < spikeConfigs.length; i++) {
      const s = spikeConfigs[i];
      const wobble = Math.sin(timeSec * (isBreathingFire ? 16 : 5) + i * 0.9) * (isBreathingFire ? 0.08 : 0.03);
      const bx = Math.cos(s.angle) * rx * 0.92;
      const by = oy + Math.sin(s.angle) * ry * 0.94;
      const spikeH = scale * s.size;
      const spikeW = spikeH * 0.78;

      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(s.angle + Math.PI * 0.5 + wobble);

      ctx.beginPath();
      ctx.moveTo(-spikeW * 0.55, spikeH * 0.12);
      ctx.quadraticCurveTo(0, -spikeH * 1.05, spikeW * 0.55, spikeH * 0.12);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, -spikeH, 0, spikeH * 0.15);
      grad.addColorStop(0, isBreathingFire ? "#fef08a" : "#fef9c3");
      grad.addColorStop(0.5, "#fde047");
      grad.addColorStop(1, "#f59e0b");

      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = Math.max(2.5, scale * 0.026);
      ctx.strokeStyle = "#92400e";
      ctx.lineJoin = "round";
      ctx.stroke();

      ctx.restore();
    }
  }

  _drawHoodSpotsAndHighlights(ctx, rx, ry, oy, scale) {
    // Cute emerald polka-dot spots on plush hood
    const spots = [
      { x: -rx * 0.74, y: oy - ry * 0.12, r: scale * 0.095 },
      { x: -rx * 0.62, y: oy + ry * 0.44, r: scale * 0.075 },
      { x: rx * 0.75, y: oy - ry * 0.08, r: scale * 0.09 },
      { x: rx * 0.64, y: oy + ry * 0.42, r: scale * 0.072 },
      { x: -rx * 0.5, y: oy - ry * 0.72, r: scale * 0.068 },
      { x: rx * 0.48, y: oy - ry * 0.7, r: scale * 0.065 },
    ];

    ctx.fillStyle = "rgba(21, 128, 61, 0.34)";
    for (const sp of spots) {
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, TAU);
      ctx.fill();
    }

    // Soft glossy plush highlight arc on top-left of hood
    ctx.beginPath();
    ctx.ellipse(-rx * 0.28, oy - ry * 0.76, rx * 0.22, ry * 0.07, -0.3, 0, TAU);
    ctx.fillStyle = "rgba(255, 255, 255, 0.32)";
    ctx.fill();
  }

  _drawCuteRimTeeth(ctx, cutoutRx, cutoutRy, cutoutOy, scale) {
    // 4 tiny adorable rounded plush white teeth hanging slightly from top forehead rim
    const toothCount = 4;
    const spread = cutoutRx * 0.52;
    const toothW = scale * 0.075;
    const toothH = scale * 0.085;

    for (let i = 0; i < toothCount; i++) {
      const t = (i / (toothCount - 1)) * 2 - 1; // -1..1
      const tx = t * spread;
      // Follow top ellipse curve
      const normX = tx / cutoutRx;
      const ty = cutoutOy - cutoutRy * Math.sqrt(Math.max(0.05, 1 - normX * normX));

      ctx.save();
      ctx.translate(tx, ty - toothH * 0.05);
      ctx.rotate(t * 0.22);

      ctx.beginPath();
      ctx.moveTo(-toothW * 0.5, 0);
      ctx.quadraticCurveTo(0, toothH * 1.25, toothW * 0.5, 0);
      ctx.closePath();

      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.lineWidth = Math.max(1.8, scale * 0.016);
      ctx.strokeStyle = "#15803d";
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawHoodFaceFeatures(ctx, outerRx, outerRy, hoodOy, cutoutRy, cutoutOy, scale, excite, isBreathingFire) {
    // Position cute dino eyes comfortably in the forehead space of the hood
    const topRimY = cutoutOy - cutoutRy;
    const topHoodY = hoodOy - outerRy;
    const eyeY = lerp(topRimY, topHoodY, 0.56);
    const eyeSpacing = outerRx * 0.35;
    const eyeR = scale * (0.145 + excite * 0.018);

    for (const side of [-1, 1]) {
      const ex = side * eyeSpacing;

      // Soft green eyelid puff behind eye
      ctx.beginPath();
      ctx.arc(ex, eyeY - eyeR * 0.1, eyeR * 1.22, 0, TAU);
      ctx.fillStyle = "#4ade80";
      ctx.fill();
      ctx.lineWidth = Math.max(2.5, scale * 0.025);
      ctx.strokeStyle = "#14532d";
      ctx.stroke();

      // White eyeball
      ctx.beginPath();
      ctx.arc(ex, eyeY, eyeR, 0, TAU);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.lineWidth = Math.max(2, scale * 0.02);
      ctx.strokeStyle = "#14532d";
      ctx.stroke();

      // Glossy cute pupil (slightly cross-eyed / playful)
      const pupilR = eyeR * (isBreathingFire ? 0.58 : 0.52);
      const px = ex - side * eyeR * 0.1;
      const py = eyeY + eyeR * 0.06;

      ctx.beginPath();
      ctx.arc(px, py, pupilR, 0, TAU);
      ctx.fillStyle = "#0f172a";
      ctx.fill();

      // Big primary sparkle
      ctx.beginPath();
      ctx.arc(px + pupilR * 0.34, py - pupilR * 0.34, pupilR * 0.32, 0, TAU);
      ctx.fillStyle = "#ffffff";
      ctx.fill();

      // Tiny secondary sparkle
      ctx.beginPath();
      ctx.arc(px - pupilR * 0.28, py + pupilR * 0.3, pupilR * 0.16, 0, TAU);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    }

    // Two tiny cute dino nostrils between eyes and rim
    const nostrilY = lerp(eyeY, topRimY, 0.68);
    const nostrilSpacing = scale * 0.09;
    const nostrilR = scale * 0.026;

    ctx.fillStyle = "#14532d";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * nostrilSpacing, nostrilY, nostrilR * 1.15, nostrilR * 0.85, side * 0.3, 0, TAU);
      ctx.fill();
    }
  }

  _drawHoodBlush(ctx, outerRx, cutoutRx, cutoutOy, scale, isBreathingFire) {
    const blushX = lerp(cutoutRx, outerRx, 0.52);
    const blushY = cutoutOy + scale * 0.14;
    const rx = scale * 0.095;
    const ry = scale * 0.06;

    ctx.save();
    ctx.fillStyle = isBreathingFire ? "rgba(251, 113, 133, 0.85)" : "rgba(251, 113, 133, 0.65)";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * blushX, blushY, rx, ry, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawChinPaws(ctx, w, h, scale, timeSec, isBreathingFire) {
    // Cute little yellow-belly collar tab + tiny green dino paws tucked under chin
    const chinY = h * 0.68;
    const pawBob = Math.sin(timeSec * (isBreathingFire ? 14 : 4)) * scale * 0.018;

    // Cute pale-yellow dino belly bib
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, chinY + scale * 0.08, w * 0.42, scale * 0.18, 0, 0, TAU);
    ctx.fillStyle = "#fef08a";
    ctx.fill();
    ctx.lineWidth = Math.max(2.5, scale * 0.024);
    ctx.strokeStyle = "#15803d";
    ctx.stroke();

    // Two little cute dino paws hugging the chin
    for (const side of [-1, 1]) {
      const px = side * w * 0.42;
      const py = chinY + scale * 0.02 + pawBob * side;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(side * -0.35);

      ctx.beginPath();
      ctx.ellipse(0, 0, scale * 0.12, scale * 0.085, 0, 0, TAU);
      ctx.fillStyle = "#4ade80";
      ctx.fill();
      ctx.lineWidth = Math.max(2.2, scale * 0.022);
      ctx.strokeStyle = "#14532d";
      ctx.stroke();

      // Tiny white claws
      ctx.fillStyle = "#ffffff";
      for (const c of [-1, 0, 1]) {
        ctx.beginPath();
        ctx.arc(-side * scale * 0.09, c * scale * 0.038, scale * 0.022, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }
}
