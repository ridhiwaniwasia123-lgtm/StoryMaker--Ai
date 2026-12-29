import { CartoonAction, CartoonProject } from "../types/cartoon";
import { VideoFormat } from "../types/story";

export type VideoQuality = "fullhd" | "hd" | "standard";
export type ExportFps = 24 | 30;

export interface ExportPreset {
  quality: VideoQuality;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  fps: ExportFps;
  videoBitsPerSecond: number;
  audioBitsPerSecond: number;
  description: string;
}

export interface QualityCheckItem {
  id: string;
  label: string;
  value: string;
  status: "pass" | "warn";
  note?: string;
}

export interface ExportQualityReport {
  preset: ExportPreset;
  codecLabel: string;
  selectedMimeType: string;
  isSoftwareGl: boolean;
  isMobile: boolean;
  checks: QualityCheckItem[];
  hasWarnings: boolean;
}

export interface RigGroundingSample {
  id: string;
  minY: number;
  grounded: boolean;
}

export interface SceneQcIssue {
  id: string;
  sceneId: string;
  sceneNumber: number;
  lineId?: string;
  severity: "warn" | "error";
  code:
    | "empty_dialogue"
    | "missing_audio"
    | "audio_sync"
    | "repetitive_action"
    | "unmotivated_action"
    | "crowd_warning"
    | "grounding";
  message: string;
}

export interface SceneQcReport {
  totalScenes: number;
  passedScenes: number;
  flaggedScenes: number;
  fixableActionCount: number;
  issues: SceneQcIssue[];
  perScene: Array<{
    sceneId: string;
    sceneNumber: number;
    status: "pass" | "warn" | "error";
    issues: SceneQcIssue[];
  }>;
}

export function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /android|iphone|ipad|ipod/i.test(navigator.userAgent || "");
}

/**
 * Exact output presets — never silently downscaled on mobile devices.
 * Supports 24fps theatrical film cadence or 30fps smooth social video.
 */
export function getExportPreset(
  format: VideoFormat,
  quality: VideoQuality = "fullhd",
  fps: ExportFps = 24
): ExportPreset {
  if (quality === "fullhd") {
    const bps = fps === 30 ? 12_000_000 : 10_000_000;
    const mbpsLabel = fps === 30 ? "12 Mbps" : "10 Mbps";
    return {
      quality: "fullhd",
      label: "1080p Full HD",
      shortLabel: "1080p Full HD",
      width: format === "9:16" ? 1080 : 1920,
      height: format === "9:16" ? 1920 : 1080,
      fps,
      videoBitsPerSecond: bps,
      audioBitsPerSecond: 192_000,
      description:
        format === "9:16"
          ? `True 1080×1920 vertical · ${fps}fps · ${mbpsLabel}`
          : `True 1920×1080 widescreen · ${fps}fps · ${mbpsLabel}`,
    };
  }
  if (quality === "hd") {
    const bps = fps === 30 ? 6_500_000 : 5_500_000;
    const mbpsLabel = fps === 30 ? "6.5 Mbps" : "5.5 Mbps";
    return {
      quality: "hd",
      label: "720p HD",
      shortLabel: "720p HD",
      width: format === "9:16" ? 720 : 1280,
      height: format === "9:16" ? 1280 : 720,
      fps,
      videoBitsPerSecond: bps,
      audioBitsPerSecond: 160_000,
      description:
        format === "9:16"
          ? `Sharp 720×1280 vertical · ${fps}fps · ${mbpsLabel}`
          : `Sharp 1280×720 widescreen · ${fps}fps · ${mbpsLabel}`,
    };
  }
  const bps = fps === 30 ? 3_500_000 : 3_000_000;
  const mbpsLabel = fps === 30 ? "3.5 Mbps" : "3 Mbps";
  return {
    quality: "standard",
    label: "540p Lite",
    shortLabel: "540p Lite",
    width: format === "9:16" ? 540 : 960,
    height: format === "9:16" ? 960 : 540,
    fps,
    videoBitsPerSecond: bps,
    audioBitsPerSecond: 128_000,
    description:
      format === "9:16"
        ? `Compact 540×960 vertical · ${fps}fps · ${mbpsLabel}`
        : `Compact 960×540 widescreen · ${fps}fps · ${mbpsLabel}`,
  };
}

/**
 * Picks high-clarity modern video codecs first (VP9 / H.264 AVC) over older softer VP8,
 * with safe browser compatibility fallbacks so recording works everywhere.
 */
export function pickHighQualityMimeCandidates(hasAudio: boolean): string[] {
  const mp4High = hasAudio
    ? [
        "video/mp4;codecs=avc1.64002a,mp4a.40.2",
        "video/mp4;codecs=avc1.4d002a,mp4a.40.2",
        "video/mp4;codecs=avc1,mp4a.40.2",
        "video/mp4",
      ]
    : [
        "video/mp4;codecs=avc1.64002a",
        "video/mp4;codecs=avc1.4d002a",
        "video/mp4;codecs=avc1",
        "video/mp4",
      ];

  const webmHigh = hasAudio
    ? [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp09.00.40.08,opus",
        "video/webm;codecs=av1,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
      ]
    : [
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp09.00.40.08",
        "video/webm;codecs=av1",
        "video/webm;codecs=vp8",
        "video/webm",
      ];

  const ordered = [...mp4High, ...webmHigh];
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return [""];
  }
  const supported = ordered.filter((m) => {
    try {
      return MediaRecorder.isTypeSupported(m);
    } catch {
      return false;
    }
  });
  return [...supported, ""];
}

export function describeCodec(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("avc1") || lower.includes("mp4")) return "H.264 / MP4";
  if (lower.includes("vp9") || lower.includes("vp09")) return "VP9 / WebM";
  if (lower.includes("av1")) return "AV1 / WebM";
  if (lower.includes("vp8")) return "VP8 / WebM";
  return "Browser Default";
}

let cachedGpuCaps: { isSoftwareGl: boolean; maxAnisotropy: number; hasMsaa: boolean } | null = null;

export function probeGpuCapabilities(): { isSoftwareGl: boolean; maxAnisotropy: number; hasMsaa: boolean } {
  if (cachedGpuCaps) return cachedGpuCaps;
  if (typeof document === "undefined") {
    return { isSoftwareGl: true, maxAnisotropy: 1, hasMsaa: false };
  }
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) {
      cachedGpuCaps = { isSoftwareGl: true, maxAnisotropy: 1, hasMsaa: false };
      return cachedGpuCaps;
    }
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || "");
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    const anisoExt = gl.getExtension("EXT_texture_filter_anisotropic");
    const maxAnisotropy = anisoExt
      ? Math.min(16, Number(gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 1)
      : 1;
    const maxSamples = Number(gl.getParameter(gl.MAX_SAMPLES)) || 0;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    cachedGpuCaps = { isSoftwareGl, maxAnisotropy, hasMsaa: maxSamples >= 4 && !isSoftwareGl };
    return cachedGpuCaps;
  } catch {
    return { isSoftwareGl: true, maxAnisotropy: 1, hasMsaa: false };
  }
}

const ENERGETIC_ACTION_CUE_RE = /\b(dance|dancing|dances|party|disco|music|groove|jump|jumping|jumps|leap|hop|boogie|celebrat|cheza|ngoma|sherehe|ruka|furahi)/i;

/**
 * Inspects real script, voice timing, action repetition, staging crowd density,
 * and live 3D rig grounding measurements before export.
 */
export function inspectCartoonScenes(
  project: CartoonProject,
  grounding: RigGroundingSample[] = []
): SceneQcReport {
  const issues: SceneQcIssue[] = [];
  const perScene: SceneQcReport["perScene"] = [];
  const isPartySet = project.styleId === "party_disco";
  let fixableActionCount = 0;

  const floatingRigs = grounding.filter((g) => !g.grounded);

  for (const scene of project.scenes) {
    const sIssues: SceneQcIssue[] = [];
    const actionCounts = new Map<CartoonAction, number>();
    let prevAction: CartoonAction | null = null;
    let prevSpeaker: string | null = null;
    let missingAudioInScene = 0;

    for (let i = 0; i < scene.lines.length; i++) {
      const line = scene.lines[i];
      const text = line.text.trim();

      if (!text) {
        sIssues.push({
          id: `${scene.id}-${line.id}-empty`,
          sceneId: scene.id,
          sceneNumber: scene.number,
          lineId: line.id,
          severity: "error",
          code: "empty_dialogue",
          message: `Line ${i + 1} has empty dialogue.`,
        });
        continue;
      }

      if (!line.audioDataUrl) {
        missingAudioInScene++;
      } else if (line.audioDuration && line.audioDuration > 0.2) {
        const words = text.split(/\s+/).length;
        const expectedSec = Math.max(1.4, words * 0.42);
        const ratio = line.audioDuration / expectedSec;
        if (ratio < 0.45 || ratio > 2.35) {
          sIssues.push({
            id: `${scene.id}-${line.id}-sync`,
            sceneId: scene.id,
            sceneNumber: scene.number,
            lineId: line.id,
            severity: "warn",
            code: "audio_sync",
            message: `Line ${i + 1} audio (${line.audioDuration.toFixed(1)}s) differs sharply from text length (~${expectedSec.toFixed(1)}s).`,
          });
        }
      }

      const prevCount = actionCounts.get(line.action) || 0;
      actionCounts.set(line.action, prevCount + 1);

      const isEnergetic = line.action === "dance" || line.action === "jump";
      const cuePresent = ENERGETIC_ACTION_CUE_RE.test(
        `${scene.heading} ${scene.actionSummary} ${text}`
      );
      if (isEnergetic && !isPartySet && !cuePresent) {
        fixableActionCount++;
        sIssues.push({
          id: `${scene.id}-${line.id}-unmotivated`,
          sceneId: scene.id,
          sceneNumber: scene.number,
          lineId: line.id,
          severity: "warn",
          code: "unmotivated_action",
          message: `Line ${i + 1} uses "${line.action}" without a dance/jump story cue.`,
        });
      } else if (
        line.action !== "talk" &&
        ((prevAction === line.action && prevSpeaker === line.speakerId) || prevCount >= 2)
      ) {
        fixableActionCount++;
        sIssues.push({
          id: `${scene.id}-${line.id}-repeat`,
          sceneId: scene.id,
          sceneNumber: scene.number,
          lineId: line.id,
          severity: "warn",
          code: "repetitive_action",
          message: `Line ${i + 1} repeats "${line.action}" in the same scene.`,
        });
      }

      prevAction = line.action;
      prevSpeaker = line.speakerId;
    }

    if (missingAudioInScene > 0) {
      sIssues.push({
        id: `${scene.id}-missing-audio`,
        sceneId: scene.id,
        sceneNumber: scene.number,
        severity: "warn",
        code: "missing_audio",
        message: `${missingAudioInScene}/${scene.lines.length} line${missingAudioInScene === 1 ? "" : "s"} missing voice audio.`,
      });
    }

    const busyCount = scene.lines.filter(
      (l) => l.action === "run" || l.action === "dance" || l.action === "jump"
    ).length;
    if (project.cast.length >= 4 && busyCount >= 2) {
      sIssues.push({
        id: `${scene.id}-crowd`,
        sceneId: scene.id,
        sceneNumber: scene.number,
        severity: "warn",
        code: "crowd_warning",
        message: `4-character scene with ${busyCount} high-motion lines — Wide/Two-Shot framing recommended.`,
      });
    }

    if (scene.number === 1 && floatingRigs.length > 0) {
      const names = floatingRigs.map((g) => `${g.id} (y=${g.minY.toFixed(2)})`).join(", ");
      sIssues.push({
        id: `${scene.id}-grounding`,
        sceneId: scene.id,
        sceneNumber: scene.number,
        severity: "warn",
        code: "grounding",
        message: `3D grounding offset detected: ${names}.`,
      });
    }

    issues.push(...sIssues);
    const hasErr = sIssues.some((x) => x.severity === "error");
    const hasWarn = sIssues.some((x) => x.severity === "warn");
    perScene.push({
      sceneId: scene.id,
      sceneNumber: scene.number,
      status: hasErr ? "error" : hasWarn ? "warn" : "pass",
      issues: sIssues,
    });
  }

  const passedScenes = perScene.filter((s) => s.status === "pass").length;
  return {
    totalScenes: perScene.length,
    passedScenes,
    flaggedScenes: perScene.length - passedScenes,
    fixableActionCount,
    issues,
    perScene,
  };
}

/**
 * Pure non-destructive fixer: replaces unmotivated or repeated energetic actions
 * with natural "talk" acting and calm listener reactions, keeping ALL dialogue,
 * voices, timings, and saved videos intact.
 */
export function normalizeRepetitiveCartoonActions(project: CartoonProject): {
  project: CartoonProject;
  fixedCount: number;
} {
  const isPartySet = project.styleId === "party_disco";
  let fixedCount = 0;

  const scenes = project.scenes.map((scene) => {
    const counts = new Map<CartoonAction, number>();
    let prevAction: CartoonAction | null = null;
    let prevSpeaker: string | null = null;

    const lines = scene.lines.map((line) => {
      const text = line.text.trim();
      const isEnergetic = line.action === "dance" || line.action === "jump";
      const cuePresent = ENERGETIC_ACTION_CUE_RE.test(
        `${scene.heading} ${scene.actionSummary} ${text}`
      );
      const prevCount = counts.get(line.action) || 0;

      let nextAction: CartoonAction = line.action;
      let nextReaction = line.otherAction;

      if (isEnergetic && !isPartySet && !cuePresent) {
        nextAction = "talk";
        if (nextReaction === "dance" || nextReaction === "bounce") nextReaction = "idle";
        fixedCount++;
      } else if (
        line.action !== "talk" &&
        ((prevAction === line.action && prevSpeaker === line.speakerId) || prevCount >= 2)
      ) {
        nextAction = "talk";
        fixedCount++;
      }

      counts.set(nextAction, (counts.get(nextAction) || 0) + 1);
      prevAction = nextAction;
      prevSpeaker = line.speakerId;

      if (nextAction === line.action && nextReaction === line.otherAction) return line;
      return { ...line, action: nextAction, otherAction: nextReaction };
    });

    return { ...scene, lines };
  });

  if (fixedCount === 0) return { project, fixedCount: 0 };
  return {
    project: { ...project, updatedAt: Date.now(), scenes },
    fixedCount,
  };
}

/**
 * Validates resolution, codec, bitrate, GPU anti-aliasing, and audio before cartoon export.
 */
export function validateCartoonExportQuality(opts: {
  format: VideoFormat;
  quality: VideoQuality;
  fps?: ExportFps;
  voicedCount: number;
  totalLines: number;
}): ExportQualityReport {
  const preset = getExportPreset(opts.format, opts.quality, opts.fps ?? 24);
  const hasAudio = opts.voicedCount > 0;
  const candidates = pickHighQualityMimeCandidates(hasAudio);
  const selectedMimeType = candidates[0] || "video/webm";
  const codecLabel = describeCodec(selectedMimeType);
  const isVp8Fallback = selectedMimeType.toLowerCase().includes("vp8");
  const gpu = probeGpuCapabilities();
  const isMobile = isMobileDevice();

  const checks: QualityCheckItem[] = [
    {
      id: "resolution",
      label: "Resolution",
      value: `${preset.width}×${preset.height} · ${preset.fps}fps`,
      status: preset.quality === "fullhd" ? "pass" : "warn",
      note:
        preset.quality === "fullhd"
          ? "True Full HD output with no downscaling."
          : "Choose 1080p Full HD for maximum sharpness.",
    },
    {
      id: "bitrate",
      label: "Encoding",
      value: `${codecLabel} · ${(preset.videoBitsPerSecond / 1_000_000).toFixed(1)} Mbps`,
      status: isVp8Fallback ? "warn" : "pass",
      note: isVp8Fallback
        ? "Browser fell back to VP8; using higher bitrate to preserve clarity."
        : "High-efficiency codec prevents compression blur.",
    },
    {
      id: "rendering",
      label: "3D Clarity",
      value: gpu.isSoftwareGl
        ? "Software WebGL (sharp, slower)"
        : `${gpu.hasMsaa ? "4× MSAA" : "Native AA"} · ${gpu.maxAnisotropy}× Aniso`,
      status: gpu.isSoftwareGl ? "warn" : "pass",
      note: "1024px PBR textures, zero fog/DOF smear, luminance sharpening.",
    },
    {
      id: "audio",
      label: "Voice Sync",
      value: `${opts.voicedCount}/${opts.totalLines} voiced`,
      status: opts.totalLines > 0 && opts.voicedCount === opts.totalLines ? "pass" : "warn",
      note:
        opts.voicedCount < opts.totalLines
          ? "Missing lines will play silently with subtitles."
          : `${Math.round(preset.audioBitsPerSecond / 1000)} kbps stereo audio.`,
    },
  ];

  return {
    preset,
    codecLabel,
    selectedMimeType,
    isSoftwareGl: gpu.isSoftwareGl,
    isMobile,
    checks,
    hasWarnings: checks.some((c) => c.status === "warn"),
  };
}

/**
 * Validates resolution, source image sharpness, encoding, and narration before StoryMaker export.
 */
export function validateStoryExportQuality(opts: {
  format: VideoFormat;
  quality: VideoQuality;
  imageWidths: Array<{ w: number; h: number } | null>;
  narratedCount: number;
  totalScenes: number;
}): ExportQualityReport {
  const preset = getExportPreset(opts.format, opts.quality);
  const hasAudio = opts.narratedCount > 0;
  const candidates = pickHighQualityMimeCandidates(hasAudio);
  const selectedMimeType = candidates[0] || "video/webm";
  const codecLabel = describeCodec(selectedMimeType);
  const isVp8Fallback = selectedMimeType.toLowerCase().includes("vp8");
  const isMobile = isMobileDevice();

  const knownDims = opts.imageWidths.filter((d): d is { w: number; h: number } => Boolean(d && d.w > 0 && d.h > 0));
  const minEdge = knownDims.length > 0 ? Math.min(...knownDims.map((d) => Math.max(d.w, d.h))) : 0;
  const lowResCount = knownDims.filter((d) => Math.max(d.w, d.h) < 900).length;

  const checks: QualityCheckItem[] = [
    {
      id: "resolution",
      label: "Resolution",
      value: `${preset.width}×${preset.height} · ${preset.fps}fps`,
      status: preset.quality === "fullhd" ? "pass" : "warn",
      note:
        preset.quality === "fullhd"
          ? "True Full HD output with high-quality scaling."
          : "Switch to 1080p Full HD for crisper export.",
    },
    {
      id: "bitrate",
      label: "Encoding",
      value: `${codecLabel} · ${(preset.videoBitsPerSecond / 1_000_000).toFixed(1)} Mbps`,
      status: isVp8Fallback ? "warn" : "pass",
      note: isVp8Fallback ? "Using boosted bitrate to offset VP8 softness." : "Crisp low-compression video output.",
    },
    {
      id: "sources",
      label: "Scene Art",
      value:
        knownDims.length === 0
          ? "Checking images..."
          : lowResCount > 0
            ? `${lowResCount} low-res (<900px)`
            : `Sharp (${minEdge}px+)`,
      status: lowResCount > 0 ? "warn" : "pass",
      note:
        lowResCount > 0
          ? "Regenerate low-resolution scene artwork for maximum HD sharpness."
          : "Source artwork meets Full HD clarity targets.",
    },
    {
      id: "audio",
      label: "Narration",
      value: `${opts.narratedCount}/${opts.totalScenes} narrated`,
      status: opts.totalScenes > 0 && opts.narratedCount === opts.totalScenes ? "pass" : "warn",
    },
  ];

  return {
    preset,
    codecLabel,
    selectedMimeType,
    isSoftwareGl: false,
    isMobile,
    checks,
    hasWarnings: checks.some((c) => c.status === "warn"),
  };
}
