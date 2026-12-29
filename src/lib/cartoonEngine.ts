import {
  CARTOON_STYLE_MAP,
  CartoonAction,
  CartoonDialogueLine,
  CartoonEmotion,
  CartoonProject,
  CartoonScene,
  CartoonStyleId,
  FRUIT_MAP,
  FruitId,
  ReactionAction,
} from "../types/cartoon";

/**
 * Extracts a compact ~20Hz amplitude envelope (values 0..1) from an AudioBuffer
 * so fruit mouths lip-sync accurately with real Gemini voiceover dialogue.
 */
export function computeLipSyncEnvelope(buffer: AudioBuffer, samplesPerSecond = 20): number[] {
  const channel = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(buffer.sampleRate / samplesPerSecond));
  const out: number[] = [];
  let maxRms = 0.01;

  for (let i = 0; i < channel.length; i += step) {
    let sum = 0;
    const end = Math.min(channel.length, i + step);
    const count = end - i;
    for (let j = i; j < end; j++) {
      const v = channel[j];
      sum += v * v;
    }
    const rms = Math.sqrt(sum / Math.max(1, count));
    if (rms > maxRms) maxRms = rms;
    out.push(rms);
  }

  return out.map((v) => Math.min(1, Math.pow(v / maxRms, 0.72)));
}

export async function extractLipSyncFromDataUrl(dataUrl: string): Promise<{ duration: number; envelope: number[] }> {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return { duration: 3.5, envelope: [] };

    const comma = dataUrl.indexOf(",");
    if (comma === -1) return { duration: 3.5, envelope: [] };
    const bin = atob(dataUrl.slice(comma + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

    const ctx = new AudioCtx();
    try {
      const buf = await ctx.decodeAudioData(bytes.buffer);
      const envelope = computeLipSyncEnvelope(buf, 20);
      return { duration: buf.duration, envelope };
    } finally {
      await ctx.close().catch(() => {});
    }
  } catch {
    return { duration: 3.5, envelope: [] };
  }
}

export interface CartoonTimelineSegment {
  type: "title" | "line";
  sceneIndex: number;
  lineIndex: number;
  startSec: number;
  durationSec: number;
  scene: CartoonScene;
  line: CartoonDialogueLine | null;
}

export function buildCartoonTimeline(
  project: CartoonProject,
  includeTitleCard = true
): { segments: CartoonTimelineSegment[]; totalDuration: number } {
  const segments: CartoonTimelineSegment[] = [];
  let cursor = 0;

  if (includeTitleCard && project.scenes.length > 0) {
    segments.push({
      type: "title",
      sceneIndex: 0,
      lineIndex: -1,
      startSec: 0,
      durationSec: 2.6,
      scene: project.scenes[0],
      line: null,
    });
    cursor += 2.6;
  }

  project.scenes.forEach((scene, sIdx) => {
    scene.lines.forEach((line, lIdx) => {
      const dur = line.audioDuration && line.audioDuration > 0.8
        ? line.audioDuration + 0.4
        : Math.max(2.6, line.durationSeconds || 3.6);
      segments.push({
        type: "line",
        sceneIndex: sIdx,
        lineIndex: lIdx,
        startSec: cursor,
        durationSec: dur,
        scene,
        line,
      });
      cursor += dur;
    });
  });

  return { segments, totalDuration: Math.max(2.6, cursor) };
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Draws lively animated cartoon backgrounds (zero per-frame shadowBlur, light allocations).
 */
function drawCartoonWorld(
  ctx: CanvasRenderingContext2D,
  styleId: CartoonStyleId,
  width: number,
  height: number,
  timeSec: number
) {
  const style = CARTOON_STYLE_MAP[styleId];
  const horizonY = height * 0.66;

  // Sky / backdrop
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, style.skyTop);
  sky.addColorStop(1, style.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  if (styleId === "sunny_kitchen") {
    // Cozy warm tiled wall
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    const tileW = Math.round(width * 0.14);
    for (let x = 0; x < width; x += tileW) {
      ctx.fillRect(x, 0, 1.5, horizonY);
    }
    for (let y = 0; y < horizonY; y += tileW) {
      ctx.fillRect(0, y, width, 1.5);
    }

    // Sunlit window with drifting clouds
    const winW = width * 0.44;
    const winH = height * 0.30;
    const winX = (width - winW) / 2;
    const winY = height * 0.12;
    ctx.fillStyle = "#BAE6FD";
    drawRoundedRect(ctx, winX, winY, winW, winH, 16);
    ctx.fill();

    // Cloud inside window
    ctx.save();
    ctx.beginPath();
    drawRoundedRect(ctx, winX, winY, winW, winH, 16);
    ctx.clip();
    const cx = winX + ((timeSec * 14) % (winW + 80)) - 40;
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.beginPath();
    ctx.arc(cx, winY + winH * 0.34, winW * 0.11, 0, Math.PI * 2);
    ctx.arc(cx + winW * 0.1, winY + winH * 0.30, winW * 0.13, 0, Math.PI * 2);
    ctx.arc(cx + winW * 0.22, winY + winH * 0.36, winW * 0.09, 0, Math.PI * 2);
    ctx.fill();
    // Sun corner
    ctx.fillStyle = "#FDE047";
    ctx.beginPath();
    ctx.arc(winX + winW * 0.82, winY + winH * 0.24, winW * 0.10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Window frame
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = Math.max(4, width * 0.012);
    drawRoundedRect(ctx, winX, winY, winW, winH, 16);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(winX + winW / 2, winY);
    ctx.lineTo(winX + winW / 2, winY + winH);
    ctx.moveTo(winX, winY + winH / 2);
    ctx.lineTo(winX + winW, winY + winH / 2);
    ctx.stroke();

    // Party bunting flags swaying gently
    const flagCount = 8;
    const flagW = width / flagCount;
    const colors = ["#F97316", "#FACC15", "#14B8A6", "#F43F5E"];
    for (let i = 0; i < flagCount; i++) {
      const sway = Math.sin(timeSec * 2 + i * 0.6) * 4;
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.moveTo(i * flagW, 0);
      ctx.lineTo((i + 1) * flagW, 0);
      ctx.lineTo(i * flagW + flagW / 2 + sway, height * 0.075);
      ctx.closePath();
      ctx.fill();
    }

    // Wooden kitchen counter stage
    ctx.fillStyle = "#D97706";
    ctx.fillRect(0, horizonY, width, height * 0.06);
    ctx.fillStyle = "#92400E";
    ctx.fillRect(0, horizonY + height * 0.06, width, height - horizonY);
    ctx.fillStyle = "rgba(255,237,213,0.18)";
    ctx.fillRect(0, horizonY + 4, width, 6);
  } else if (styleId === "tropical_beach") {
    // Crisp golden sun
    const sunX = width * 0.78;
    const sunY = height * 0.16;
    const sunR = Math.min(width, height) * 0.095;
    ctx.fillStyle = "#FDE047";
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();

    // Floating clouds
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    for (let c = 0; c < 2; c++) {
      const cx = ((c * width * 0.56 + timeSec * (16 + c * 6)) % (width + 160)) - 80;
      const cy = height * (0.14 + c * 0.09);
      const r = width * (0.06 + c * 0.015);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.9, cy - r * 0.2, r * 1.15, 0, Math.PI * 2);
      ctx.arc(cx + r * 1.8, cy + r * 0.05, r * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    // Animated turquoise ocean waves
    const seaY = horizonY - height * 0.13;
    ctx.fillStyle = "#0284C7";
    ctx.fillRect(0, seaY, width, height * 0.15);
    ctx.fillStyle = "#06B6D4";
    for (let i = 0; i < 3; i++) {
      const wy = seaY + i * height * 0.045;
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      for (let x = 0; x <= width + 20; x += 24) {
        const wave = Math.sin(x * 0.02 + timeSec * (2.2 + i * 0.5) + i) * 6;
        ctx.lineTo(x, wy + wave);
      }
      ctx.lineTo(width, horizonY);
      ctx.closePath();
      ctx.fill();
    }

    // Swaying palm tree silhouette left
    const sway = Math.sin(timeSec * 1.4) * 8;
    ctx.strokeStyle = "#78350F";
    ctx.lineWidth = Math.max(10, width * 0.032);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(width * 0.06, horizonY + 12);
    ctx.quadraticCurveTo(width * 0.09, horizonY - height * 0.26, width * 0.14 + sway, horizonY - height * 0.44);
    ctx.stroke();

    const topX = width * 0.14 + sway;
    const topY = horizonY - height * 0.44;
    ctx.fillStyle = "#16A34A";
    for (let f = -2; f <= 2; f++) {
      ctx.save();
      ctx.translate(topX, topY);
      ctx.rotate(f * 0.55 + Math.sin(timeSec * 1.8 + f) * 0.08);
      ctx.beginPath();
      ctx.ellipse(width * 0.085, 0, width * 0.095, width * 0.025, 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Golden sand beach stage
    ctx.fillStyle = "#FCD34D";
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.quadraticCurveTo(width * 0.5, horizonY - height * 0.04, width, horizonY + height * 0.01);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#F59E0B";
    ctx.fillRect(0, horizonY + height * 0.16, width, height);
  } else if (styleId === "fruit_market") {
    // Market clouds
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (let c = 0; c < 3; c++) {
      const cx = ((c * width * 0.4 + timeSec * 10) % (width + 140)) - 70;
      const cy = height * (0.20 + (c % 2) * 0.07);
      const r = width * 0.055;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.9, cy - r * 0.18, r * 1.08, 0, Math.PI * 2);
      ctx.fill();
    }

    // Striped canopy awning
    const stripeCount = 10;
    const sw = width / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#EA580C" : "#FEF3C7";
      ctx.fillRect(i * sw, 0, sw + 1, height * 0.11);
      ctx.beginPath();
      ctx.arc(i * sw + sw / 2, height * 0.11, sw / 2, 0, Math.PI);
      ctx.fill();
    }

    // Cozy market buildings background
    const houses = [
      { x: 0, w: 0.24, h: 0.24, col: "#FED7AA" },
      { x: 0.26, w: 0.22, h: 0.20, col: "#FDE68A" },
      { x: 0.52, w: 0.24, h: 0.26, col: "#BBF7D0" },
      { x: 0.78, w: 0.22, h: 0.21, col: "#FECDD3" },
    ];
    houses.forEach((b) => {
      const bx = b.x * width;
      const bw = b.w * width;
      const bh = b.h * height;
      ctx.fillStyle = b.col;
      ctx.fillRect(bx, horizonY - bh, bw, bh);
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.fillRect(bx + bw * 0.22, horizonY - bh * 0.72, bw * 0.24, bh * 0.24);
      ctx.fillRect(bx + bw * 0.56, horizonY - bh * 0.72, bw * 0.24, bh * 0.24);
    });

    // Cobblestone ground
    ctx.fillStyle = "#E7E5E4";
    ctx.fillRect(0, horizonY, width, height - horizonY);
    ctx.fillStyle = "#D6D3D1";
    ctx.fillRect(0, horizonY + height * 0.08, width, height);
  } else if (styleId === "modern_cafe") {
    // Cream plaster interior & sunlit French window
    ctx.fillStyle = "#F4EEE4";
    ctx.fillRect(0, 0, width, horizonY);
    const winW = width * 0.48;
    const winH = height * 0.40;
    const winX = (width - winW) / 2;
    const winY = height * 0.12;
    ctx.fillStyle = "#93C5FD";
    drawRoundedRect(ctx, winX, winY, winW, winH, 8);
    ctx.fill();
    ctx.strokeStyle = "#202124";
    ctx.lineWidth = Math.max(4, width * 0.01);
    drawRoundedRect(ctx, winX, winY, winW, winH, 8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(winX + winW / 2, winY);
    ctx.lineTo(winX + winW / 2, winY + winH);
    ctx.moveTo(winX, winY + winH * 0.45);
    ctx.lineTo(winX + winW, winY + winH * 0.45);
    ctx.stroke();
    // Wainscot & warm walnut floor
    ctx.fillStyle = "#3F2A1D";
    ctx.fillRect(0, horizonY - height * 0.11, width, height * 0.11);
    ctx.fillStyle = "#C9A25E";
    ctx.fillRect(0, horizonY - height * 0.11, width, 4);
    ctx.fillStyle = "#B08056";
    ctx.fillRect(0, horizonY, width, height - horizonY);
  } else if (styleId === "city_plaza") {
    // Crisp urban skyline silhouette
    const towers = [
      { x: 0.02, w: 0.16, h: 0.34, col: "#93A8BC" },
      { x: 0.20, w: 0.18, h: 0.44, col: "#7A93AA" },
      { x: 0.41, w: 0.20, h: 0.48, col: "#68829C" },
      { x: 0.64, w: 0.17, h: 0.38, col: "#859FB5" },
      { x: 0.83, w: 0.16, h: 0.31, col: "#9BB0C2" },
    ];
    towers.forEach((tw) => {
      const tx = tw.x * width;
      const tWidth = tw.w * width;
      const tHeight = tw.h * height;
      ctx.fillStyle = tw.col;
      ctx.fillRect(tx, horizonY - tHeight, tWidth, tHeight);
    });
    // Storefront awning strip
    ctx.fillStyle = "#1F4E5F";
    ctx.fillRect(0, horizonY - height * 0.10, width, height * 0.035);
    // Clean granite plaza floor
    ctx.fillStyle = "#D8D5CE";
    ctx.fillRect(0, horizonY, width, height - horizonY);
    ctx.fillStyle = "#C5C0B6";
    ctx.fillRect(0, horizonY + height * 0.12, width, height);
  } else {
    // Party disco stage with swinging spotlights
    const beam1X = width * (0.28 + Math.sin(timeSec * 1.1) * 0.18);
    const beam2X = width * (0.72 + Math.cos(timeSec * 1.3) * 0.18);
    ctx.fillStyle = "rgba(251, 191, 36, 0.16)";
    ctx.beginPath();
    ctx.moveTo(width * 0.2, 0);
    ctx.lineTo(beam1X - width * 0.14, horizonY + 80);
    ctx.lineTo(beam1X + width * 0.14, horizonY + 80);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(244, 114, 182, 0.15)";
    ctx.beginPath();
    ctx.moveTo(width * 0.8, 0);
    ctx.lineTo(beam2X - width * 0.14, horizonY + 80);
    ctx.lineTo(beam2X + width * 0.14, horizonY + 80);
    ctx.closePath();
    ctx.fill();

    // Twinkling confetti stars
    const confettiColors = ["#FACC15", "#FB7185", "#38BDF8", "#4ADE80"];
    for (let i = 0; i < 20; i++) {
      const x = ((Math.sin(i * 41.3) * 0.5 + 0.5) * width + timeSec * (i % 2 === 0 ? 12 : -10) + width) % width;
      const y = ((i * 53 + timeSec * (32 + (i % 4) * 10)) % horizonY);
      ctx.fillStyle = confettiColors[i % confettiColors.length];
      ctx.fillRect(x, y, 6, 6);
    }

    // Glowing disco dance floor
    const cols = 6;
    const cw = width / cols;
    const floorColors = ["#4F46E5", "#DB2777", "#D97706", "#0D9488"];
    for (let i = 0; i < cols; i++) {
      const pulseIdx = (i + Math.floor(timeSec * 2.5)) % floorColors.length;
      ctx.fillStyle = floorColors[pulseIdx];
      ctx.globalAlpha = 0.52;
      ctx.fillRect(i * cw, horizonY, cw - 2, height - horizonY);
    }
    ctx.globalAlpha = 1;
  }
}

/**
 * Draws a single articulated, glossy 3D-shaded cartoon fruit character with
 * expressive blinking eyes, lip-synced talking mouth, swinging arms, and walking/dancing legs!
 */
function drawCartoonFruit(
  ctx: CanvasRenderingContext2D,
  fruitId: FruitId,
  centerX: number,
  groundY: number,
  unit: number,
  timeSec: number,
  seed: number,
  opts: {
    action: CartoonAction | ReactionAction;
    emotion: CartoonEmotion;
    isSpeaking: boolean;
    mouthOpen: number; // 0..1
    lookDir: number; // -1 left, 0 center, +1 right
  }
) {
  const f = FRUIT_MAP[fruitId];
  const { action, emotion, isSpeaking, mouthOpen, lookDir } = opts;

  let bobY = Math.sin(timeSec * 3 + seed) * unit * 0.04;
  let tilt = 0;
  let scaleX = 1;
  let scaleY = 1;
  let walkPhase = 0;
  let jumpOffset = 0;
  let armLAngle = -0.35;
  let armRAngle = 0.35;
  let legLAngle = 0;
  let legRAngle = 0;

  if (action === "walk") {
    walkPhase = timeSec * 8.5 + seed;
    bobY = -Math.abs(Math.sin(walkPhase)) * unit * 0.14;
    legLAngle = Math.sin(walkPhase) * 0.55;
    legRAngle = -Math.sin(walkPhase) * 0.55;
    armLAngle = -0.35 - Math.sin(walkPhase) * 0.65;
    armRAngle = 0.35 + Math.sin(walkPhase) * 0.65;
    tilt = Math.sin(walkPhase) * 0.06;
  } else if (action === "dance") {
    const dp = timeSec * 7.2 + seed;
    bobY = -Math.abs(Math.sin(dp)) * unit * 0.18;
    tilt = Math.sin(dp * 0.5) * 0.18;
    scaleX = 1 + Math.cos(dp * 2) * 0.05;
    scaleY = 1 - Math.cos(dp * 2) * 0.05;
    armLAngle = -1.35 + Math.sin(dp) * 0.65;
    armRAngle = 1.35 + Math.cos(dp) * 0.65;
    legLAngle = Math.sin(dp) * 0.48;
    legRAngle = -Math.sin(dp) * 0.48;
  } else if (action === "laugh") {
    const lp = timeSec * 16 + seed;
    bobY = -Math.abs(Math.sin(lp * 0.5)) * unit * 0.11;
    tilt = Math.sin(lp) * 0.10;
    scaleX = 1 + Math.sin(lp) * 0.04;
    scaleY = 1 - Math.sin(lp) * 0.04;
    armLAngle = -0.95 + Math.sin(lp) * 0.18;
    armRAngle = 0.95 - Math.sin(lp) * 0.18;
  } else if (action === "jump" || action === "celebrate") {
    const jp = (timeSec * 3.2 + seed * 0.4) % 1;
    const arc = Math.sin(jp * Math.PI);
    jumpOffset = arc * unit * 0.58;
    scaleX = arc < 0.12 ? 1.1 : 0.96;
    scaleY = arc < 0.12 ? 0.9 : 1.05;
    armLAngle = -2.25 + Math.sin(timeSec * 9) * 0.25;
    armRAngle = 2.25 - Math.sin(timeSec * 9) * 0.25;
    legLAngle = arc * 0.35;
    legRAngle = -arc * 0.35;
  } else if (action === "wave") {
    armRAngle = 2.1 + Math.sin(timeSec * 10 + seed) * 0.42;
    armLAngle = -0.35 + Math.sin(timeSec * 3 + seed) * 0.1;
    bobY = Math.sin(timeSec * 4 + seed) * unit * 0.05;
  } else if (action === "clap") {
    const cp = Math.abs(Math.sin(timeSec * 9 + seed));
    armLAngle = -0.85 - cp * 0.55;
    armRAngle = 0.85 + cp * 0.55;
    bobY = -cp * unit * 0.08;
  } else if (action === "bounce") {
    bobY = -Math.abs(Math.sin(timeSec * 4.6 + seed)) * unit * 0.10;
    armLAngle = -0.5 + Math.sin(timeSec * 4.6 + seed) * 0.16;
    armRAngle = 0.5 - Math.sin(timeSec * 4.6 + seed) * 0.16;
  } else if (isSpeaking) {
    bobY = -mouthOpen * unit * 0.06;
    armLAngle = -0.6 - mouthOpen * 0.45 + Math.sin(timeSec * 5) * 0.12;
    armRAngle = 0.6 + mouthOpen * 0.45 + Math.cos(timeSec * 5) * 0.12;
    tilt = Math.sin(timeSec * 4) * 0.04;
  }

  // Ground shadow (shrinks when jumping!)
  const shadowScale = Math.max(0.45, 1 - jumpOffset / (unit * 1.4));
  ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
  ctx.beginPath();
  ctx.ellipse(centerX, groundY + unit * 0.03, unit * 0.55 * shadowScale, unit * 0.11 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  const bodyCenterY = groundY - unit * 0.96 + bobY - jumpOffset;

  ctx.save();
  ctx.translate(centerX, bodyCenterY);
  ctx.rotate(tilt);
  ctx.scale(scaleX, scaleY);

  // ---- LEGS & SNEAKERS ----
  const drawLeg = (side: -1 | 1, angle: number) => {
    ctx.save();
    ctx.translate(side * unit * 0.24, unit * 0.48);
    ctx.rotate(angle);

    // Limb
    ctx.strokeStyle = f.limbColor;
    ctx.lineWidth = Math.max(5, unit * 0.14);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, unit * 0.40);
    ctx.stroke();

    // Cute sneaker shoe
    ctx.fillStyle = f.shoeColor;
    drawRoundedRect(ctx, -unit * 0.16, unit * 0.34, unit * 0.36, unit * 0.18, unit * 0.09);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.18)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // White sole stripe
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(-unit * 0.13, unit * 0.48, unit * 0.30, unit * 0.045);

    ctx.restore();
  };

  drawLeg(-1, legLAngle);
  drawLeg(1, legRAngle);

  // ---- ARMS & HANDS ----
  const drawArm = (side: -1 | 1, angle: number) => {
    ctx.save();
    const attachX = side * (fruitId === "banana" ? unit * 0.36 : fruitId === "watermelon" ? unit * 0.56 : unit * 0.50);
    ctx.translate(attachX, unit * 0.06);
    ctx.rotate(angle);

    ctx.strokeStyle = f.limbColor;
    ctx.lineWidth = Math.max(5, unit * 0.12);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(side * unit * 0.16, unit * 0.20, 0, unit * 0.42);
    ctx.stroke();

    // Gloved or colored hand
    ctx.fillStyle = f.hasGloves ? "#FFFFFF" : f.limbColor;
    ctx.beginPath();
    ctx.arc(0, unit * 0.45, unit * 0.115, 0, Math.PI * 2);
    ctx.fill();
    if (f.hasGloves) {
      ctx.strokeStyle = "rgba(0,0,0,0.15)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  };

  drawArm(-1, armLAngle);
  drawArm(1, armRAngle);

  // ---- 3D-SHADED FRUIT BODY ----
  if (fruitId === "mango") {
    // Leaf + stem
    ctx.strokeStyle = "#713F12";
    ctx.lineWidth = unit * 0.07;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(unit * 0.05, -unit * 0.58);
    ctx.lineTo(unit * 0.14, -unit * 0.78);
    ctx.stroke();

    ctx.save();
    ctx.translate(-unit * 0.08, -unit * 0.68);
    ctx.rotate(-0.35 + Math.sin(timeSec * 3) * 0.06);
    ctx.fillStyle = "#16A34A";
    ctx.beginPath();
    ctx.ellipse(0, 0, unit * 0.30, unit * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const grad = ctx.createRadialGradient(-unit * 0.18, -unit * 0.28, unit * 0.1, 0, 0, unit * 0.78);
    grad.addColorStop(0, "#FEF08A");
    grad.addColorStop(0.35, "#FB923C");
    grad.addColorStop(0.85, "#EA580C");
    grad.addColorStop(1, "#C2410C");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -unit * 0.64);
    ctx.bezierCurveTo(unit * 0.66, -unit * 0.62, unit * 0.68, unit * 0.56, 0, unit * 0.58);
    ctx.bezierCurveTo(-unit * 0.62, unit * 0.58, -unit * 0.66, -unit * 0.56, 0, -unit * 0.64);
    ctx.closePath();
    ctx.fill();

    // Red mango blush on top-right
    ctx.fillStyle = "rgba(225, 29, 72, 0.34)";
    ctx.beginPath();
    ctx.ellipse(unit * 0.22, -unit * 0.28, unit * 0.26, unit * 0.22, 0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (fruitId === "banana") {
    // Curved sunny banana body
    const grad = ctx.createLinearGradient(-unit * 0.4, -unit * 0.8, unit * 0.4, unit * 0.6);
    grad.addColorStop(0, "#FEF08A");
    grad.addColorStop(0.5, "#FACC15");
    grad.addColorStop(1, "#CA8A04");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-unit * 0.08, -unit * 0.82);
    ctx.bezierCurveTo(unit * 0.44, -unit * 0.76, unit * 0.48, unit * 0.48, unit * 0.08, unit * 0.62);
    ctx.bezierCurveTo(-unit * 0.42, unit * 0.56, -unit * 0.46, -unit * 0.58, -unit * 0.08, -unit * 0.82);
    ctx.closePath();
    ctx.fill();

    // Stem tip
    ctx.fillStyle = "#78350F";
    drawRoundedRect(ctx, -unit * 0.14, -unit * 0.94, unit * 0.18, unit * 0.16, 4);
    ctx.fill();

    // Cute peel flaps
    ctx.fillStyle = "#FEF9C3";
    ctx.beginPath();
    ctx.moveTo(-unit * 0.32, unit * 0.08);
    ctx.quadraticCurveTo(-unit * 0.60, unit * 0.12, -unit * 0.52, unit * 0.34);
    ctx.lineTo(-unit * 0.28, unit * 0.24);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(unit * 0.32, unit * 0.08);
    ctx.quadraticCurveTo(unit * 0.60, unit * 0.12, unit * 0.52, unit * 0.34);
    ctx.lineTo(unit * 0.28, unit * 0.24);
    ctx.closePath();
    ctx.fill();
  } else if (fruitId === "watermelon") {
    // Little top sprout
    ctx.strokeStyle = "#15803D";
    ctx.lineWidth = unit * 0.05;
    ctx.beginPath();
    ctx.moveTo(0, -unit * 0.64);
    ctx.lineTo(0, -unit * 0.82);
    ctx.stroke();
    ctx.fillStyle = "#22C55E";
    ctx.beginPath();
    ctx.ellipse(-unit * 0.12, -unit * 0.82, unit * 0.13, unit * 0.07, -0.4, 0, Math.PI * 2);
    ctx.ellipse(unit * 0.12, -unit * 0.82, unit * 0.13, unit * 0.07, 0.4, 0, Math.PI * 2);
    ctx.fill();

    // Juicy coral wedge
    const grad = ctx.createRadialGradient(-unit * 0.1, -unit * 0.2, unit * 0.08, 0, 0.1, unit * 0.82);
    grad.addColorStop(0, "#FDA4AF");
    grad.addColorStop(0.4, "#FB7185");
    grad.addColorStop(1, "#E11D48");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -unit * 0.66);
    ctx.lineTo(unit * 0.68, unit * 0.34);
    ctx.quadraticCurveTo(0, unit * 0.64, -unit * 0.68, unit * 0.34);
    ctx.closePath();
    ctx.fill();

    // Green rind arc
    ctx.strokeStyle = "#DCFCE7";
    ctx.lineWidth = unit * 0.08;
    ctx.beginPath();
    ctx.moveTo(-unit * 0.66, unit * 0.33);
    ctx.quadraticCurveTo(0, unit * 0.64, unit * 0.66, unit * 0.33);
    ctx.stroke();

    ctx.strokeStyle = "#16A34A";
    ctx.lineWidth = unit * 0.12;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-unit * 0.68, unit * 0.40);
    ctx.quadraticCurveTo(0, unit * 0.72, unit * 0.68, unit * 0.40);
    ctx.stroke();

    // Dark seeds
    ctx.fillStyle = "#451A03";
    [
      [-0.28, 0.22],
      [0.28, 0.22],
      [0, 0.32],
      [-0.14, -0.34],
      [0.14, -0.34],
    ].forEach(([sx, sy]) => {
      ctx.beginPath();
      ctx.ellipse(sx * unit, sy * unit, unit * 0.032, unit * 0.052, sx * 0.8, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (fruitId === "orange") {
    // Stem + leaf
    ctx.strokeStyle = "#15803D";
    ctx.lineWidth = unit * 0.065;
    ctx.beginPath();
    ctx.moveTo(0, -unit * 0.56);
    ctx.lineTo(0, -unit * 0.76);
    ctx.stroke();
    ctx.fillStyle = "#22C55E";
    ctx.beginPath();
    ctx.ellipse(unit * 0.20, -unit * 0.72, unit * 0.24, unit * 0.11, -0.32, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createRadialGradient(-unit * 0.2, -unit * 0.25, unit * 0.08, 0, 0, unit * 0.68);
    grad.addColorStop(0, "#FDBA74");
    grad.addColorStop(0.5, "#F97316");
    grad.addColorStop(1, "#C2410C");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, unit * 0.58, 0, Math.PI * 2);
    ctx.fill();

    // Subtle peel dimples
    ctx.fillStyle = "rgba(154, 52, 18, 0.22)";
    [
      [-0.36, -0.18], [-0.42, 0.14], [0.38, -0.22], [0.40, 0.16], [-0.18, 0.42], [0.22, 0.38],
    ].forEach(([dx, dy]) => {
      ctx.beginPath();
      ctx.arc(dx * unit, dy * unit, 2.2, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (fruitId === "apple") {
    // Stem + leaf
    ctx.strokeStyle = "#78350F";
    ctx.lineWidth = unit * 0.07;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, -unit * 0.46);
    ctx.quadraticCurveTo(unit * 0.05, -unit * 0.68, unit * 0.10, -unit * 0.78);
    ctx.stroke();
    ctx.fillStyle = "#22C55E";
    ctx.beginPath();
    ctx.ellipse(unit * 0.22, -unit * 0.68, unit * 0.24, unit * 0.11, -0.35, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createRadialGradient(-unit * 0.22, -unit * 0.24, unit * 0.08, 0, 0, unit * 0.72);
    grad.addColorStop(0, "#FCA5A5");
    grad.addColorStop(0.32, "#EF4444");
    grad.addColorStop(0.85, "#B91C1C");
    grad.addColorStop(1, "#7F1D1D");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -unit * 0.44);
    ctx.bezierCurveTo(unit * 0.36, -unit * 0.66, unit * 0.68, -unit * 0.36, unit * 0.60, unit * 0.18);
    ctx.bezierCurveTo(unit * 0.54, unit * 0.58, unit * 0.18, unit * 0.64, 0, unit * 0.54);
    ctx.bezierCurveTo(-unit * 0.18, unit * 0.64, -unit * 0.54, unit * 0.58, -unit * 0.60, unit * 0.18);
    ctx.bezierCurveTo(-unit * 0.68, -unit * 0.36, -unit * 0.36, -unit * 0.66, 0, -unit * 0.44);
    ctx.closePath();
    ctx.fill();
  } else {
    // Pineapple spiky green crown
    ctx.fillStyle = "#16A34A";
    [-0.45, -0.22, 0, 0.22, 0.45].forEach((ang, idx) => {
      ctx.save();
      ctx.translate(0, -unit * 0.50);
      ctx.rotate(ang + Math.sin(timeSec * 3.2 + idx) * 0.05);
      ctx.beginPath();
      ctx.moveTo(-unit * 0.11, 0);
      ctx.lineTo(0, -unit * (idx === 2 ? 0.56 : 0.44));
      ctx.lineTo(unit * 0.11, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });

    const grad = ctx.createRadialGradient(-unit * 0.16, -unit * 0.18, unit * 0.08, 0, 0, unit * 0.68);
    grad.addColorStop(0, "#FEF08A");
    grad.addColorStop(0.5, "#F59E0B");
    grad.addColorStop(1, "#B45309");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, unit * 0.50, unit * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    // Diamond pattern
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, unit * 0.50, unit * 0.58, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = "rgba(120, 53, 15, 0.26)";
    ctx.lineWidth = 2;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(i * unit * 0.28 - unit * 0.4, -unit * 0.6);
      ctx.lineTo(i * unit * 0.28 + unit * 0.4, unit * 0.6);
      ctx.moveTo(i * unit * 0.28 + unit * 0.4, -unit * 0.6);
      ctx.lineTo(i * unit * 0.28 - unit * 0.4, unit * 0.6);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Soft 3D specular highlight on body
  ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
  ctx.beginPath();
  ctx.ellipse(-unit * 0.20, -unit * 0.28, unit * 0.12, unit * 0.20, 0.45, 0, Math.PI * 2);
  ctx.fill();

  // ---- EXPRESSIVE FACE ----
  const faceY = fruitId === "banana" ? -unit * 0.24 : fruitId === "watermelon" ? unit * 0.0 : -unit * 0.08;
  const eyeGap = unit * 0.20;
  const eyeR = unit * 0.125;

  // Periodic natural blinking
  const blinkCycle = (timeSec + seed * 1.7) % 3.6;
  const isBlinking = blinkCycle > 3.44;
  const isHappySquint = action === "laugh" || emotion === "laugh";

  // Rosy cheeks
  ctx.fillStyle = f.cheekColor;
  ctx.globalAlpha = 0.42;
  ctx.beginPath();
  ctx.ellipse(-eyeGap * 1.32, faceY + unit * 0.15, unit * 0.10, unit * 0.065, 0, 0, Math.PI * 2);
  ctx.ellipse(eyeGap * 1.32, faceY + unit * 0.15, unit * 0.10, unit * 0.065, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Eyes
  [-1, 1].forEach((side) => {
    const ex = side * eyeGap;
    if (isHappySquint || isBlinking) {
      ctx.strokeStyle = "#18181B";
      ctx.lineWidth = Math.max(2.5, unit * 0.055);
      ctx.lineCap = "round";
      ctx.beginPath();
      if (isHappySquint) {
        ctx.arc(ex, faceY + unit * 0.02, eyeR * 0.72, Math.PI * 1.15, Math.PI * 1.85);
      } else {
        ctx.moveTo(ex - eyeR * 0.7, faceY);
        ctx.lineTo(ex + eyeR * 0.7, faceY);
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.ellipse(ex, faceY, eyeR, eyeR * 1.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(24,24,27,0.22)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Tracking pupil
      const px = ex + lookDir * eyeR * 0.25;
      const py = faceY + (emotion === "excited" ? -eyeR * 0.08 : eyeR * 0.06);
      ctx.fillStyle = "#292524";
      ctx.beginPath();
      ctx.arc(px, py, eyeR * 0.56, 0, Math.PI * 2);
      ctx.fill();
      // Catchlight sparkle
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(px - eyeR * 0.20, py - eyeR * 0.22, eyeR * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }

    // Eyebrows
    const browY = faceY - eyeR * 1.45 - (emotion === "surprised" || emotion === "excited" ? unit * 0.06 : 0);
    ctx.strokeStyle = "#451A03";
    ctx.lineWidth = Math.max(2.5, unit * 0.05);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(ex - eyeR * 0.65, browY + (emotion === "cheeky" ? side * 3 : 0));
    ctx.quadraticCurveTo(ex, browY - unit * 0.05, ex + eyeR * 0.65, browY);
    ctx.stroke();
  });

  // Animated talking/laughing mouth
  const mouthY = faceY + unit * 0.21;
  const openAmt = isSpeaking ? Math.max(0.18, mouthOpen) : action === "laugh" ? 0.92 : emotion === "surprised" ? 0.75 : 0;

  if (openAmt > 0.14) {
    const mw = unit * (0.18 + openAmt * 0.12);
    const mh = unit * (0.08 + openAmt * 0.17);
    ctx.fillStyle = "#450A0A";
    ctx.beginPath();
    ctx.ellipse(0, mouthY, mw, mh, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cute tongue
    ctx.fillStyle = "#FB7185";
    ctx.beginPath();
    ctx.ellipse(0, mouthY + mh * 0.45, mw * 0.55, mh * 0.42, 0, Math.PI, 0, true);
    ctx.fill();

    // White teeth strip
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(-mw * 0.55, mouthY - mh * 0.68, mw * 1.1, Math.min(mh * 0.36, unit * 0.07));
  } else {
    ctx.strokeStyle = "#450A0A";
    ctx.lineWidth = Math.max(2.5, unit * 0.05);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, mouthY - unit * 0.08, unit * 0.15, 0.22 * Math.PI, 0.78 * Math.PI);
    ctx.stroke();
  }

  ctx.restore();

  // ---- LIVELY ACTION PARTICLES ----
  if (action === "laugh") {
    ctx.save();
    ctx.font = `700 ${Math.round(unit * 0.24)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = "#18181B";
    ctx.lineWidth = 3;
    const burstY = bodyCenterY - unit * 0.85 - ((timeSec * 45 + seed * 10) % 28);
    const burstX = centerX + Math.sin(timeSec * 6 + seed) * unit * 0.35;
    ctx.strokeText("HA!", burstX, burstY);
    ctx.fillText("HA!", burstX, burstY);
    ctx.restore();
  } else if (action === "dance") {
    ctx.save();
    ctx.fillStyle = "#FACC15";
    ctx.font = `700 ${Math.round(unit * 0.28)}px sans-serif`;
    const ny = bodyCenterY - unit * 0.82 - ((timeSec * 36 + seed * 13) % 34);
    const nx = centerX + Math.sin(timeSec * 4 + seed) * unit * 0.42;
    ctx.fillText("♪", nx, ny);
    ctx.restore();
  } else if (action === "walk") {
    // Tiny sneaker dust puff
    const puffP = (timeSec * 3 + seed) % 1;
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.5 * (1 - puffP)).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(centerX - unit * (0.28 + puffP * 0.25), groundY - puffP * unit * 0.15, unit * (0.08 + puffP * 0.08), 0, Math.PI * 2);
    ctx.fill();
  }
}

export interface RenderCartoonFrameOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  project: CartoonProject;
  segment: CartoonTimelineSegment;
  localElapsed: number;
  timeSec: number;
  showSubtitles: boolean;
}

export function renderCartoonFrame({
  ctx,
  width,
  height,
  project,
  segment,
  localElapsed,
  timeSec,
  showSubtitles,
}: RenderCartoonFrameOptions) {
  drawCartoonWorld(ctx, project.styleId, width, height, timeSec);

  const isVertical = height > width;
  const cast = project.cast.slice(0, 4);
  const groundY = height * (isVertical ? 0.72 : 0.78);
  const baseUnit = isVertical
    ? Math.min(width * 0.22, width / (cast.length * 1.42))
    : Math.min(height * 0.24, width / (cast.length * 2.15));

  const spacing = isVertical
    ? Math.min(width * 0.34, (width * 0.84) / Math.max(1, cast.length))
    : Math.min(width * 0.26, (width * 0.78) / Math.max(1, cast.length));

  const startX = width / 2 - ((cast.length - 1) * spacing) / 2;

  const activeLine = segment.line;
  const speakerIdx = activeLine ? cast.indexOf(activeLine.speakerId as FruitId) : -1;

  // Compute live mouth open amount from real WAV lip-sync envelope OR lively syllable rhythm
  let mouthOpen = 0;
  if (activeLine && speakerIdx !== -1) {
    const env = activeLine.lipSyncEnvelope;
    if (env && env.length > 0) {
      const idx = Math.min(env.length - 1, Math.max(0, Math.floor(localElapsed * 20)));
      mouthOpen = env[idx];
    } else {
      // Natural lively speech pulse when voiceover hasn't been generated yet
      mouthOpen = 0.25 + 0.65 * Math.abs(Math.sin(localElapsed * 11.5) * Math.cos(localElapsed * 4.2));
    }
  }

  // Draw all fruit characters consistently in the same order
  let speakerX = width / 2;
  cast.forEach((fruitId, i) => {
    const isSpeaking = segment.type === "line" && activeLine?.speakerId === fruitId;
    let x = startX + i * spacing;

    const action: CartoonAction | ReactionAction =
      segment.type === "title"
        ? i % 2 === 0
          ? "dance"
          : "wave"
        : isSpeaking && activeLine
        ? activeLine.action
        : activeLine
        ? activeLine.otherAction
        : "idle";

    if (action === "walk") {
      // Walk gently back and forth around their stage spot
      x += Math.sin(timeSec * 1.4 + i * 1.9) * Math.min(baseUnit * 0.75, width * 0.08);
    }

    if (isSpeaking) speakerX = x;

    const emotion: CartoonEmotion =
      segment.type === "title"
        ? "excited"
        : isSpeaking && activeLine
        ? activeLine.emotion
        : activeLine?.action === "laugh"
        ? "laugh"
        : "happy";

    const lookDir =
      speakerIdx === -1 || i === speakerIdx ? 0 : speakerIdx > i ? 1 : -1;

    drawCartoonFruit(ctx, fruitId, x, groundY, baseUnit, timeSec, i * 1.7, {
      action,
      emotion,
      isSpeaking,
      mouthOpen: isSpeaking ? mouthOpen : 0,
      lookDir,
    });
  });

  // Title card overlay
  if (segment.type === "title") {
    ctx.save();
    ctx.fillStyle = "rgba(24, 24, 27, 0.56)";
    ctx.fillRect(0, 0, width, height * 0.36);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const kickerSize = Math.round(width * (isVertical ? 0.032 : 0.020));
    ctx.font = `600 ${kickerSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = "#FDE68A";
    ctx.fillText(
      project.language === "sw" ? "Katuni ya Matunda Yanayoongea" : "Talking Fruits Cartoon",
      width / 2,
      height * 0.09
    );

    const titleSize = Math.round(width * (isVertical ? 0.072 : 0.048));
    ctx.font = `700 ${titleSize}px "Fraunces", Georgia, serif`;
    const titleLines = wrapLines(ctx, project.title, width * 0.84).slice(0, 2);
    titleLines.forEach((ln, idx) => {
      const y = height * 0.18 + idx * (titleSize * 1.15);
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillText(ln, width / 2, y + 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(ln, width / 2, y);
    });
    ctx.restore();
    return;
  }

  // Quiet top scene heading
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const labelSize = Math.round(width * (isVertical ? 0.029 : 0.017));
  ctx.font = `600 ${labelSize}px "Plus Jakarta Sans", sans-serif`;
  const heading = `${project.language === "sw" ? "Sehemu" : "Scene"} ${segment.scene.number} · ${segment.scene.heading}`;
  ctx.fillStyle = "rgba(24, 24, 27, 0.55)";
  const hw = ctx.measureText(heading).width + 24;
  drawRoundedRect(ctx, width * 0.04, height * 0.035, Math.min(width * 0.92, hw), labelSize + 16, 10);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(heading, width * 0.04 + 12, height * 0.035 + 8);
  ctx.restore();

  // Comic speech bubble above speaking character
  if (showSubtitles && activeLine) {
    ctx.save();
    const isNarrator = activeLine.speakerId === "narrator";
    const fontSize = Math.round(width * (isVertical ? 0.040 : 0.024));
    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    const maxBubbleW = width * (isVertical ? 0.84 : 0.62);
    const lines = wrapLines(ctx, activeLine.text, maxBubbleW - 36).slice(0, 4);
    const lineH = fontSize * 1.35;
    const bubbleH = lines.length * lineH + 28 + (isNarrator ? 0 : fontSize * 0.9);
    const bubbleW = Math.min(
      maxBubbleW,
      Math.max(...lines.map((l) => ctx.measureText(l).width)) + 44
    );

    let bx = isNarrator ? (width - bubbleW) / 2 : speakerX - bubbleW / 2;
    bx = Math.max(width * 0.05, Math.min(width * 0.95 - bubbleW, bx));
    const by = Math.max(height * 0.13, groundY - baseUnit * 2.15 - bubbleH - 12);

    // Bubble drop shadow (no shadowBlur!)
    ctx.fillStyle = "rgba(24, 24, 27, 0.18)";
    drawRoundedRect(ctx, bx + 3, by + 4, bubbleW, bubbleH, 18);
    ctx.fill();

    // Bubble body
    ctx.fillStyle = isNarrator ? "#18181B" : "#FFFFFF";
    drawRoundedRect(ctx, bx, by, bubbleW, bubbleH, 18);
    ctx.fill();
    ctx.strokeStyle = isNarrator ? "#F59E0B" : "#18181B";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Pointer triangle toward speaking fruit
    if (!isNarrator) {
      const tipX = Math.max(bx + 22, Math.min(bx + bubbleW - 22, speakerX));
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.moveTo(tipX - 10, by + bubbleH - 2);
      ctx.lineTo(tipX, by + bubbleH + 14);
      ctx.lineTo(tipX + 10, by + bubbleH - 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#18181B";
      ctx.beginPath();
      ctx.moveTo(tipX - 10, by + bubbleH);
      ctx.lineTo(tipX, by + bubbleH + 14);
      ctx.lineTo(tipX + 10, by + bubbleH);
      ctx.stroke();
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    let textY = by + 13;
    if (!isNarrator) {
      const meta = FRUIT_MAP[activeLine.speakerId as FruitId];
      ctx.font = `700 ${Math.round(fontSize * 0.72)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = "#C2410C";
      ctx.fillText(project.language === "sw" ? meta.nameSw : meta.nameEn, bx + bubbleW / 2, textY);
      textY += fontSize * 0.9;
    }

    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = isNarrator ? "#FFFFFF" : "#18181B";
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, bx + bubbleW / 2, textY + idx * lineH);
    });
    ctx.restore();
  }
}
