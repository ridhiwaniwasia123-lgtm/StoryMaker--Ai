import { AtmosphereEffect, CameraMove, GENRE_MAP, StoryProject, StoryScene, VideoFormat } from "../types/story";

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();
const wrapCache = new Map<string, string[]>();
const MAX_WRAP_CACHE = 120;

interface ScrimCache {
  width: number;
  height: number;
  top: CanvasGradient;
  bottom: CanvasGradient;
}
const scrimCache = new WeakMap<CanvasRenderingContext2D, ScrimCache>();

export function cleanupCanvas(canvas: HTMLCanvasElement | null) {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // ignore cleanup failures
  }
}

export function loadImageCached(url: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  const existing = imageCache.get(url);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });

  // Don't permanently cache failed loads
  promise.then((res) => {
    if (!res) imageCache.delete(url);
  });

  // Cap cache size to prevent unbounded memory growth on mobile
  if (imageCache.size > 16) {
    const oldestKey = imageCache.keys().next().value;
    if (oldestKey) imageCache.delete(oldestKey);
  }

  imageCache.set(url, promise);
  return promise;
}

/**
 * Downscales a potentially huge camera photo or artwork ONCE onto a compact
 * offscreen canvas sized to cover the target video frame with ~1.18x headroom
 * for Ken Burns motion. Cuts GPU/RAM usage drastically on Android Chrome.
 */
export async function prepareScaledSceneImage(
  url: string,
  targetW: number,
  targetH: number
): Promise<HTMLCanvasElement | HTMLImageElement | null> {
  const img = await loadImageCached(url);
  if (!img || !img.naturalWidth || !img.naturalHeight) return null;

  const headroom = 1.18;
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const targetRatio = targetW / Math.max(1, targetH);

  let drawW: number;
  let drawH: number;
  if (imgRatio > targetRatio) {
    drawH = Math.ceil(targetH * headroom);
    drawW = Math.ceil(drawH * imgRatio);
  } else {
    drawW = Math.ceil(targetW * headroom);
    drawH = Math.ceil(drawW / imgRatio);
  }

  // Only skip downscale if the source is already smaller than our target
  if (img.naturalWidth <= drawW && img.naturalHeight <= drawH) {
    return img;
  }

  const offscreen = document.createElement("canvas");
  offscreen.width = drawW;
  offscreen.height = drawH;
  const octx = offscreen.getContext("2d");
  if (!octx) return img;

  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = "high";
  octx.drawImage(img, 0, 0, drawW, drawH);
  return offscreen;
}

function getSourceDimensions(source: HTMLImageElement | HTMLCanvasElement): { w: number; h: number } {
  if (source instanceof HTMLImageElement) {
    return { w: source.naturalWidth, h: source.naturalHeight };
  }
  return { w: source.width, h: source.height };
}

function wrapTextCached(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  fontKey: string
): string[] {
  const key = `${fontKey}|${Math.round(maxWidth)}|${text}`;
  const hit = wrapCache.get(key);
  if (hit) return hit;

  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);

  if (wrapCache.size >= MAX_WRAP_CACHE) {
    const firstKey = wrapCache.keys().next().value;
    if (firstKey) wrapCache.delete(firstKey);
  }
  wrapCache.set(key, lines);
  return lines;
}

function getScrims(ctx: CanvasRenderingContext2D, width: number, height: number): ScrimCache {
  const cached = scrimCache.get(ctx);
  if (cached && cached.width === width && cached.height === height) {
    return cached;
  }
  const top = ctx.createLinearGradient(0, 0, 0, height * 0.24);
  top.addColorStop(0, "rgba(0,0,0,0.48)");
  top.addColorStop(1, "rgba(0,0,0,0)");

  const bottom = ctx.createLinearGradient(0, height * 0.5, 0, height);
  bottom.addColorStop(0, "rgba(0,0,0,0)");
  bottom.addColorStop(0.58, "rgba(0,0,0,0.42)");
  bottom.addColorStop(1, "rgba(0,0,0,0.82)");

  const entry: ScrimCache = { width, height, top, bottom };
  scrimCache.set(ctx, entry);
  return entry;
}

function drawCoverWithMotion(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLCanvasElement,
  width: number,
  height: number,
  progress: number,
  cameraMove: CameraMove
) {
  const { w: srcW, h: srcH } = getSourceDimensions(source);
  if (srcW <= 0 || srcH <= 0) return;

  const imgRatio = srcW / Math.max(1, srcH);
  const canvasRatio = width / Math.max(1, height);

  let baseW = width;
  let baseH = height;
  if (imgRatio > canvasRatio) {
    baseH = height;
    baseW = height * imgRatio;
  } else {
    baseW = width;
    baseH = width / imgRatio;
  }

  // Smooth ease-in-out
  const p = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;

  let scale = 1.08;
  let offsetX = 0;
  let offsetY = 0;

  switch (cameraMove) {
    case "zoom-in":
      scale = 1.03 + p * 0.14;
      break;
    case "zoom-out":
      scale = 1.17 - p * 0.14;
      break;
    case "pan-left":
      scale = 1.14;
      offsetX = (0.5 - p) * width * 0.08;
      break;
    case "pan-right":
      scale = 1.14;
      offsetX = (p - 0.5) * width * 0.08;
      break;
    case "drift-up":
      scale = 1.14;
      offsetY = (0.5 - p) * height * 0.07;
      break;
  }

  const drawW = baseW * scale;
  const drawH = baseH * scale;
  const x = (width - drawW) / 2 + offsetX;
  const y = (height - drawH) / 2 + offsetY;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, x, y, drawW, drawH);
}

/**
 * Lightweight zero-gradient-allocation atmosphere renderer safe for Android Chrome.
 */
function drawAtmosphere(
  ctx: CanvasRenderingContext2D,
  effect: AtmosphereEffect,
  width: number,
  height: number,
  timeSec: number,
  seed: number
) {
  if (effect === "none") return;

  ctx.save();
  if (effect === "rain") {
    ctx.strokeStyle = "rgba(226, 232, 240, 0.28)";
    ctx.lineWidth = Math.max(1, width * 0.0018);
    ctx.beginPath();
    const count = 42;
    for (let i = 0; i < count; i++) {
      const rx = ((Math.sin(i * 127.1 + seed) * 0.5 + 0.5) * width + timeSec * 70) % (width + 60) - 30;
      const ry = ((i * 63.7 + seed * 19 + timeSec * (440 + (i % 5) * 40)) % (height + 80)) - 40;
      const len = height * (0.04 + (i % 4) * 0.014);
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - len * 0.16, ry + len);
    }
    ctx.stroke();
  } else if (effect === "embers") {
    const count = 22;
    for (let i = 0; i < count; i++) {
      const bx = (Math.sin(i * 91.3 + seed) * 0.5 + 0.5) * width;
      const sway = Math.sin(timeSec * 1.4 + i) * width * 0.025;
      const y = height - (((i * 81 + timeSec * (45 + (i % 4) * 18)) % (height + 40)) - 20);
      const r = Math.max(1.5, (1.8 + (i % 3) * 1.4) * (width / 720));
      const alpha = Math.max(0.12, 0.25 + 0.4 * Math.sin(timeSec * 2.5 + i * 2));
      ctx.fillStyle = `rgba(251, 146, 60, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(bx + sway, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (effect === "sparkle") {
    // Crisp pinpoint glints only (no hazy outer halo)
    const count = 10;
    for (let i = 0; i < count; i++) {
      const x = (Math.sin(i * 47.2 + seed) * 0.5 + 0.5) * width + Math.cos(timeSec * 0.7 + i) * 10;
      const y = (Math.cos(i * 83.5 + seed) * 0.5 + 0.5) * height * 0.72 + Math.sin(timeSec * 0.6 + i) * 8;
      const r = (1.6 + (i % 3) * 0.9) * (width / 720);
      const alpha = 0.22 + 0.25 * (Math.sin(timeSec * 2.2 + i * 3) * 0.5 + 0.5);
      ctx.fillStyle = `rgba(255, 251, 235, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Note: "mist" and "sunbeams" are intentionally skipped to preserve crystal-clear visibility.
  ctx.restore();
}

export interface RenderFrameOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  story: StoryProject;
  scene: StoryScene;
  image: HTMLImageElement | HTMLCanvasElement | null;
  progress: number; // 0..1 within scene
  timeSec: number;
  showSubtitles: boolean;
  showSceneLabel: boolean;
  alpha?: number;
  /** Render as a dedicated title card */
  titleCard?: boolean;
}

export function renderStoryFrame({
  ctx,
  width,
  height,
  story,
  scene,
  image,
  progress,
  timeSec,
  showSubtitles,
  showSceneLabel,
  alpha = 1,
  titleCard = false,
}: RenderFrameOptions) {
  const genre = GENRE_MAP[story.genre];
  ctx.save();
  ctx.globalAlpha = alpha;

  // Base background fallback (solid + tint overlay instead of per-frame gradient)
  ctx.fillStyle = "#18181B";
  ctx.fillRect(0, 0, width, height);

  if (image) {
    drawCoverWithMotion(ctx, image, width, height, progress, scene.cameraMove);
  } else {
    ctx.fillStyle = scene.tintHex || genre.defaultTint;
    ctx.fillRect(0, 0, width, height);
  }

  // Ultra-subtle color grade (keeps source imagery crystal-clear and rich)
  ctx.fillStyle = scene.tintHex || genre.defaultTint;
  ctx.globalAlpha = alpha * (titleCard ? 0.22 : 0.03);
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = alpha;

  // Crisp atmosphere layer (zero fog/mist/haze)
  drawAtmosphere(ctx, scene.atmosphereEffect, width, height, timeSec, scene.number * 13);

  // Cached top & bottom contrast scrims for crisp readable subtitles
  const scrims = getScrims(ctx, width, height);
  ctx.fillStyle = scrims.top;
  ctx.fillRect(0, 0, width, height * 0.24);
  ctx.fillStyle = scrims.bottom;
  ctx.fillRect(0, height * 0.5, width, height * 0.5);

  const isVertical = height > width;
  const padX = Math.round(width * (isVertical ? 0.08 : 0.07));

  if (titleCard) {
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.fillRect(0, 0, width, height);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const kickerFont = `600 ${Math.round(width * (isVertical ? 0.032 : 0.019))}px "Plus Jakarta Sans", sans-serif`;
    ctx.font = kickerFont;
    ctx.fillStyle = "rgba(255, 237, 213, 0.92)";
    const langLabel = story.language === "sw" ? "Kiswahili" : "English";
    ctx.fillText(`${genre.label}  ·  ${langLabel}`, width / 2, height * 0.40);

    const titleSize = Math.round(width * (isVertical ? 0.085 : 0.056));
    const titleFont = `600 ${titleSize}px "Fraunces", Georgia, serif`;
    ctx.font = titleFont;
    ctx.fillStyle = "#FFFFFF";
    const titleLines = wrapTextCached(ctx, story.title, width - padX * 2, titleFont).slice(0, 3);
    const lineH = titleSize * 1.15;
    const startY = height * 0.50 - ((titleLines.length - 1) * lineH) / 2;
    titleLines.forEach((line, idx) => {
      const y = startY + idx * lineH;
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillText(line, width / 2, y + 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(line, width / 2, y);
    });

    ctx.fillStyle = "#EA580C";
    ctx.fillRect(width / 2 - 28, startY + titleLines.length * lineH + 10, 56, 3);

    if (story.logline) {
      const subSize = Math.round(width * (isVertical ? 0.035 : 0.022));
      const subFont = `400 ${subSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.font = subFont;
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      const logLines = wrapTextCached(ctx, story.logline, width - padX * 2.4, subFont).slice(0, 3);
      logLines.forEach((line, idx) => {
        ctx.fillText(line, width / 2, startY + titleLines.length * lineH + 40 + idx * (subSize * 1.4));
      });
    }

    ctx.restore();
    return;
  }

  // Top quiet scene label
  if (showSceneLabel) {
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const kickerSize = Math.round(width * (isVertical ? 0.030 : 0.017));
    ctx.font = `600 ${kickerSize}px "Plus Jakarta Sans", sans-serif`;
    const label = `${story.language === "sw" ? "Sehemu" : "Scene"} ${scene.number}  ·  ${scene.heading}`;
    const topY = Math.round(height * 0.055);
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fillText(label, padX, topY + 1.5);
    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    ctx.fillText(label, padX, topY);

    ctx.fillStyle = "#EA580C";
    ctx.fillRect(padX, topY + kickerSize + 8, 28, 2.5);
  }

  // Bottom subtitles using fast zero-allocation shadow offset (no GPU shadowBlur leak)
  if (showSubtitles && scene.narration) {
    ctx.textAlign = isVertical ? "center" : "left";
    ctx.textBaseline = "alphabetic";
    const fontSize = Math.round(width * (isVertical ? 0.044 : 0.027));
    const subFont = `500 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.font = subFont;
    const maxW = width - padX * 2;
    const allLines = wrapTextCached(ctx, scene.narration, maxW, subFont);

    const maxVisible = isVertical ? 6 : 4;
    let visibleLines = allLines;
    if (allLines.length > maxVisible) {
      const chunkCount = Math.ceil(allLines.length / maxVisible);
      const chunkIndex = Math.min(chunkCount - 1, Math.floor(progress * chunkCount));
      visibleLines = allLines.slice(chunkIndex * maxVisible, (chunkIndex + 1) * maxVisible);
    }

    const lineH = fontSize * 1.42;
    const bottomY = height - Math.round(height * (isVertical ? 0.095 : 0.085));
    const xPos = isVertical ? width / 2 : padX;
    const shadowOffset = Math.max(1.5, Math.round(fontSize * 0.075));

    visibleLines.forEach((line, i) => {
      const y = bottomY - (visibleLines.length - 1 - i) * lineH;
      ctx.fillStyle = "rgba(0, 0, 0, 0.78)";
      ctx.fillText(line, xPos, y + shadowOffset);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(line, xPos, y);
    });
  }

  ctx.restore();
}

export async function renderSceneToPngBlob(
  story: StoryProject,
  scene: StoryScene,
  format: VideoFormat = "9:16"
): Promise<Blob> {
  const width = format === "9:16" ? 1080 : 1920;
  const height = format === "9:16" ? 1920 : 1080;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");

  try {
    const url = scene.imageUrl || GENRE_MAP[story.genre].backdropUrl;
    const img = await loadImageCached(url);

    renderStoryFrame({
      ctx,
      width,
      height,
      story,
      scene,
      image: img,
      progress: 0.45,
      timeSec: scene.number * 2.1,
      showSubtitles: true,
      showSceneLabel: true,
    });

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Could not create PNG image."));
        },
        "image/png",
        0.95
      );
    });
  } finally {
    cleanupCanvas(canvas);
  }
}

export function getSceneDurationSeconds(scene: StoryScene): number {
  if (scene.audioDuration && scene.audioDuration > 1.5) {
    return scene.audioDuration + 0.65;
  }
  return Math.max(5, scene.durationSeconds || 8);
}

export function getTotalStoryDuration(story: StoryProject, includeTitleCard: boolean): number {
  const titleDur = includeTitleCard ? 2.6 : 0;
  const scenesDur = story.scenes.reduce((sum, s) => sum + getSceneDurationSeconds(s), 0);
  return titleDur + scenesDur;
}
