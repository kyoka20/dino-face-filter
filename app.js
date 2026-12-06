import { FaceLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
import { DinoRenderer } from "./dinoRenderer.js?v=3";
import { FireBreathSystem, FIRE_PRESETS, MOUTH_PRESETS } from "./fireSystem.js?v=3";
import { DinoSoundFX } from "./soundFx.js?v=3";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

// DOM Elements
const video = document.getElementById("webcam");
const canvas = document.getElementById("outputCanvas");
const ctx = canvas.getContext("2d");

const startOverlay = document.getElementById("startOverlay");
const btnStart = document.getElementById("btnStart");
const btnStartText = document.getElementById("btnStartText");
const statusText = document.getElementById("statusText");

const topBar = document.getElementById("topBar");
const bottomBar = document.getElementById("bottomBar");
const hintPill = document.getElementById("hintPill");
const flashOverlay = document.getElementById("flashOverlay");

const btnSound = document.getElementById("btnSound");
const iconSoundOn = document.getElementById("iconSoundOn");
const iconSoundOff = document.getElementById("iconSoundOff");
const btnFlip = document.getElementById("btnFlip");
const btnSettings = document.getElementById("btnSettings");
const settingsPanel = document.getElementById("settingsPanel");
const mouthSensitivity = document.getElementById("mouthSensitivity");
const fireIntensity = document.getElementById("fireIntensity");
const mouthValLabel = document.getElementById("mouthValLabel");
const fireRateLabel = document.getElementById("fireRateLabel");
const btnCapture = document.getElementById("btnCapture");

const previewModal = document.getElementById("previewModal");
const previewImg = document.getElementById("previewImg");
const btnRetake = document.getElementById("btnRetake");
const btnSave = document.getElementById("btnSave");

// Core Systems
const dinoRenderer = new DinoRenderer();
const fireSystem = new FireBreathSystem();
const soundFx = new DinoSoundFX();

let faceLandmarker = null;
let modelReadyPromise = null;
let currentStream = null;
let facingMode = "user"; // "user" (front) or "environment" (rear)
let running = false;
let lastVideoTime = -1;
let lastFrameTime = performance.now();
let lastResults = null;
let hintDismissed = false;
let capturedBlob = null;

// Preload MediaPipe FaceLandmarker in background immediately
function preloadModel() {
  if (modelReadyPromise) return modelReadyPromise;
  modelReadyPromise = (async () => {
    statusText.textContent = "Menyiapkan pelacak wajah AI...";
    const filesetResolver = await FilesetResolver.forVisionTasks(WASM_URL);
    try {
      faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath: MODEL_URL,
          delegate: "GPU",
        },
        outputFaceBlendshapes: true,
        runningMode: "VIDEO",
        numFaces: 3,
      });
    } catch {
      // Fallback to CPU delegate if GPU unavailable
      faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath: MODEL_URL,
          delegate: "CPU",
        },
        outputFaceBlendshapes: true,
        runningMode: "VIDEO",
        numFaces: 3,
      });
    }
    statusText.textContent = "Siap! Klik tombol di atas untuk mulai.";
  })().catch((err) => {
    console.error("Model load error:", err);
    statusText.textContent = "Gagal memuat model wajah. Cek koneksi internet lalu muat ulang.";
    modelReadyPromise = null;
    throw err;
  });
  return modelReadyPromise;
}

preloadModel();

async function startCamera(requestedFacing = facingMode) {
  if (currentStream) {
    currentStream.getTracks().forEach((t) => t.stop());
    currentStream = null;
  }

  const constraints = {
    audio: false,
    video: {
      facingMode: { ideal: requestedFacing },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
  };

  try {
    currentStream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch {
    // Fallback without ideal facingMode for desktop webcams
    currentStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
  }

  video.srcObject = currentStream;
  await new Promise((resolve) => {
    if (video.readyState >= 2) resolve();
    else video.onloadedmetadata = () => resolve();
  });
  await video.play();
  resizeCanvas();
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
}

window.addEventListener("resize", resizeCanvas);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    soundFx.setFireActive(false);
  }
});

function getJawOpenScore(blendshapes) {
  if (!blendshapes || !blendshapes.categories) return 0;
  for (const cat of blendshapes.categories) {
    if (cat.categoryName === "jawOpen") {
      return cat.score;
    }
  }
  return 0;
}

function renderLoop(now) {
  if (!running) return;
  requestAnimationFrame(renderLoop);

  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
  lastFrameTime = now;
  const timeSec = now / 1000;

  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    return;
  }

  const cw = canvas.width;
  const ch = canvas.height;
  const vw = video.videoWidth;
  const vh = video.videoHeight;

  // Compute aspect-fill (object-fit: cover) mapping
  const videoAspect = vw / vh;
  const canvasAspect = cw / ch;
  let drawW, drawH, offsetX, offsetY;

  if (canvasAspect > videoAspect) {
    drawW = cw;
    drawH = cw / videoAspect;
    offsetX = 0;
    offsetY = (ch - drawH) * 0.5;
  } else {
    drawH = ch;
    drawW = ch * videoAspect;
    offsetX = (cw - drawW) * 0.5;
    offsetY = 0;
  }

  const isMirrored = facingMode === "user";

  // 1. Draw live camera frame
  ctx.save();
  if (isMirrored) {
    ctx.translate(cw, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, offsetX, offsetY, drawW, drawH);
  ctx.restore();

  // 2. Run MediaPipe FaceLandmarker when video frame advances
  if (faceLandmarker && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    try {
      lastResults = faceLandmarker.detectForVideo(video, now);
    } catch (err) {
      console.warn("Face detect error:", err);
    }
  }

  // Helper to convert normalized MediaPipe [0..1] landmark to canvas pixel coordinates
  const mapPoint = (lm) => {
    const nx = isMirrored ? 1 - lm.x : lm.x;
    return {
      x: offsetX + nx * drawW,
      y: offsetY + lm.y * drawH,
    };
  };

  // 3. Process tracked faces & draw Dino costumes + Blender 3D Fire Breath
  const faces = lastResults?.faceLandmarks || [];
  const blendshapesList = lastResults?.faceBlendshapes || [];
  dinoRenderer.pruneFaces(faces.length);
  fireSystem.pruneFaces(faces.length);

  let anyFaceBreathingFire = false;

  for (let i = 0; i < faces.length; i++) {
    const landmarks = faces[i];
    const jawOpen = getJawOpenScore(blendshapesList[i]);
    const face = dinoRenderer.updateFaceState(i, landmarks, mapPoint, jawOpen, dt);
    const { isOpen } = fireSystem.updateMouthState(i, face.jaw);

    // Draw cute bright-green Dino hood around the face
    dinoRenderer.drawDinoCostume(ctx, face, isOpen, timeSec);

    // Draw Blender 3D volumetric fire jet anchored to mouth
    fireSystem.updateAndDrawFaceJet(ctx, i, face, isOpen, dt);

    if (isOpen) {
      anyFaceBreathingFire = true;

      if (!hintDismissed) {
        hintDismissed = true;
        hintPill.classList.add("fade-out");
      }
    }
  }

  // Continuous bassy fire roar + sub-bass ignition punch synced to mouth open state
  soundFx.setFireActive(anyFaceBreathingFire);

  // 4. Update & render crisp fire embers on top
  fireSystem.updateEmbers(dt);
  fireSystem.drawEmbers(ctx);
}

// Button Handlers
btnStart.addEventListener("click", async () => {
  soundFx.unlock();
  btnStart.disabled = true;
  btnStartText.textContent = "Membuka Kamera...";

  try {
    await Promise.all([preloadModel(), startCamera(facingMode)]);
    startOverlay.classList.add("hidden");
    topBar.classList.remove("hidden");
    bottomBar.classList.remove("hidden");
    running = true;
    lastFrameTime = performance.now();
    requestAnimationFrame(renderLoop);
  } catch (err) {
    console.error(err);
    btnStart.disabled = false;
    btnStartText.textContent = "Coba Lagi";
    statusText.textContent =
      "Izin kamera ditolak atau tidak tersedia. Pastikan buka lewat HTTPS & izinkan kamera.";
  }
});

btnSound.addEventListener("click", () => {
  soundFx.unlock();
  const next = !soundFx.enabled;
  soundFx.setEnabled(next);
  iconSoundOn.classList.toggle("hidden", !next);
  iconSoundOff.classList.toggle("hidden", next);
});

btnFlip.addEventListener("click", async () => {
  facingMode = facingMode === "user" ? "environment" : "user";
  try {
    await startCamera(facingMode);
  } catch (err) {
    console.warn("Flip camera failed:", err);
  }
});

btnSettings.addEventListener("click", () => {
  const isHidden = settingsPanel.classList.toggle("hidden");
  btnSettings.classList.toggle("active", !isHidden);
});

// Close settings popover when tapping canvas
canvas.addEventListener("click", () => {
  if (!settingsPanel.classList.contains("hidden")) {
    settingsPanel.classList.add("hidden");
    btnSettings.classList.remove("active");
  }
});

mouthSensitivity.addEventListener("input", () => {
  const lvl = Number(mouthSensitivity.value);
  fireSystem.setMouthPreset(lvl);
  mouthValLabel.textContent = MOUTH_PRESETS[lvl].label;
});

fireIntensity.addEventListener("input", () => {
  const lvl = Number(fireIntensity.value);
  fireSystem.setFirePreset(lvl);
  fireRateLabel.textContent = FIRE_PRESETS[lvl].label;
});

// Snapshot capture
btnCapture.addEventListener("click", () => {
  // Flash animation
  flashOverlay.classList.add("flash");
  requestAnimationFrame(() => {
    setTimeout(() => flashOverlay.classList.remove("flash"), 60);
  });

  canvas.toBlob(
    (blob) => {
      if (!blob) return;
      capturedBlob = blob;
      const url = URL.createObjectURL(blob);
      previewImg.src = url;
      previewModal.classList.remove("hidden");
    },
    "image/png",
    0.95
  );
});

btnRetake.addEventListener("click", () => {
  previewModal.classList.add("hidden");
  if (previewImg.src) {
    URL.revokeObjectURL(previewImg.src);
    previewImg.src = "";
  }
  capturedBlob = null;
});

btnSave.addEventListener("click", async () => {
  if (!capturedBlob) return;
  const filename = `dino-cam-${Date.now()}.png`;
  const file = new File([capturedBlob], filename, { type: "image/png" });

  // Prefer native Share Sheet on iPhone / Android so user can directly Save Image or share to WA
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: "Dino Cam",
        text: "Rawr! 🔥🦖",
      });
      return;
    } catch {
      // User cancelled share or fallback to download
    }
  }

  const a = document.createElement("a");
  a.href = previewImg.src;
  a.download = filename;
  a.click();
});
