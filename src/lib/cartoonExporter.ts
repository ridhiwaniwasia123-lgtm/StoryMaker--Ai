import { CartoonCameraMode, CartoonProject } from "../types/cartoon";
import { SavedVideo, VideoFormat } from "../types/story";
import { cleanupCanvas } from "./sceneCanvas";
import {
  ExportFps,
  getExportPreset,
  pickHighQualityMimeCandidates,
  VideoQuality,
} from "./exportQuality";
import { buildCartoonTimeline, renderCartoonFrame } from "./cartoonEngine";
import { Cartoon3DStage } from "./cartoon3d/stage";

export interface ExportCartoonOptions {
  project: CartoonProject;
  format: VideoFormat;
  quality?: VideoQuality;
  fps?: ExportFps;
  cameraMode?: CartoonCameraMode;
  showSubtitles: boolean;
  showTitleCard: boolean;
  onProgress?: (pct: number, label: string) => void;
  signal?: AbortSignal;
}

interface CaptureTrack extends MediaStreamTrack {
  requestFrame?: () => void;
}

function createRecorder(
  stream: MediaStream,
  hasAudio: boolean,
  videoBitsPerSecond: number,
  audioBitsPerSecond: number
) {
  let lastErr: unknown;
  for (const mimeType of pickHighQualityMimeCandidates(hasAudio)) {
    try {
      const opts: MediaRecorderOptions = { videoBitsPerSecond };
      if (mimeType) opts.mimeType = mimeType;
      if (hasAudio) opts.audioBitsPerSecond = audioBitsPerSecond;
      const recorder = new MediaRecorder(stream, opts);
      return { recorder, selectedMimeType: mimeType || recorder.mimeType || "video/webm" };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Could not initialize video recorder.");
}

async function decodeDataUrl(audioCtx: AudioContext, url: string): Promise<AudioBuffer | null> {
  try {
    let arr: ArrayBuffer;
    if (url.startsWith("data:")) {
      const comma = url.indexOf(",");
      if (comma === -1) return null;
      const bin = atob(url.slice(comma + 1));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      arr = bytes.buffer;
    } else {
      const res = await fetch(url);
      arr = await res.arrayBuffer();
    }
    return await audioCtx.decodeAudioData(arr);
  } catch {
    return null;
  }
}

export async function exportCartoonVideo({
  project,
  format,
  quality = "fullhd",
  fps: requestedFps = 24,
  cameraMode = "auto",
  showSubtitles,
  showTitleCard,
  onProgress,
  signal,
}: ExportCartoonOptions): Promise<SavedVideo> {
  if (typeof MediaRecorder === "undefined") {
    throw new Error("Video recording is not supported in this browser. Try Chrome on Android or desktop.");
  }

  // Respect exact requested resolution on ALL devices (never silently downgrade mobile Full HD!)
  const preset = getExportPreset(format, quality, requestedFps);
  const { width, height, fps, videoBitsPerSecond, audioBitsPerSecond } = preset;
  const frameIntervalMs = 1000 / fps;

  let canvas: HTMLCanvasElement | null = null;
  let stage3d: Cartoon3DStage | null = null;
  let audioCtx: AudioContext | null = null;
  let videoStream: MediaStream | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  const scheduledSources: AudioBufferSourceNode[] = [];
  let recorder: MediaRecorder | null = null;
  let abortHandler: (() => void) | null = null;

  let lastProgressAt = 0;
  let lastProgressLabel = "";
  const emitProgress = (pct: number, label: string, force = false) => {
    const now = performance.now();
    if (!force && label === lastProgressLabel && now - lastProgressAt < 220) return;
    lastProgressAt = now;
    lastProgressLabel = label;
    onProgress?.(pct, label);
  };

  try {
    emitProgress(4, "Building cinematic 3D stage...", true);

    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Could not create cartoon canvas.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    try {
      stage3d = new Cartoon3DStage(project, width, height, {
        preserveDrawingBuffer: true,
        disablePostProcessing: quality === "standard",
      });
    } catch {
      // Graceful fallback to 2D renderer only if WebGL is completely unavailable
      stage3d = null;
    }

    const { segments, totalDuration } = buildCartoonTimeline(project, showTitleCard);

    // Decode all available voice dialogue WAV clips
    const hasAnyAudio = segments.some((s) => Boolean(s.line?.audioDataUrl));
    const buffers = new Map<string, AudioBuffer>();

    if (hasAnyAudio) {
      emitProgress(10, "Syncing character voices...", true);
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        audioDest = audioCtx.createMediaStreamDestination();
        for (const seg of segments) {
          if (signal?.aborted) throw new Error("Cartoon export cancelled.");
          const url = seg.line?.audioDataUrl;
          if (url && seg.line) {
            const buf = await decodeDataUrl(audioCtx, url);
            if (buf) buffers.set(seg.line.id, buf);
            await new Promise((r) => setTimeout(r, 0));
          }
        }
      }
    }

    const testStream = canvas.captureStream(0);
    const firstTrack = testStream.getVideoTracks()[0] as CaptureTrack | undefined;
    const supportsManualFrame = typeof firstTrack?.requestFrame === "function";
    if (supportsManualFrame) {
      videoStream = testStream;
    } else {
      testStream.getTracks().forEach((t) => t.stop());
      videoStream = canvas.captureStream(fps);
    }

    const videoTrack = videoStream.getVideoTracks()[0] as CaptureTrack | undefined;
    const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    const hasDecodedAudio = Boolean(audioDest && buffers.size > 0);
    if (audioDest && hasDecodedAudio) {
      combinedTracks.push(...audioDest.stream.getAudioTracks());
    }
    const combinedStream = new MediaStream(combinedTracks);

    const { recorder: created, selectedMimeType } = createRecorder(
      combinedStream,
      hasDecodedAudio,
      videoBitsPerSecond,
      audioBitsPerSecond
    );
    recorder = created;

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<Blob>((resolve, reject) => {
      if (!recorder) return reject(new Error("Recorder missing."));
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: selectedMimeType.split(";")[0] || "video/webm" }));
      };
      recorder.onerror = (ev) => {
        reject((ev as unknown as { error?: Error }).error || new Error("Recording failed."));
      };
    });

    const paintFrame = (elapsedSec: number) => {
      const segIdx = Math.max(
        0,
        segments.findIndex((s) => elapsedSec >= s.startSec && elapsedSec < s.startSec + s.durationSec)
      );
      const seg = segments[segIdx] || segments[segments.length - 1];
      const prevSeg = segIdx > 0 ? segments[segIdx - 1] : null;
      const localElapsed = Math.max(0, elapsedSec - seg.startSec);

      if (stage3d) {
        stage3d.renderComposite(ctx, width, height, {
          project,
          segment: seg,
          prevSegment: prevSeg,
          localElapsed,
          timeSec: elapsedSec,
          cameraMode,
          showSubtitles,
        });
      } else {
        renderCartoonFrame({
          ctx,
          width,
          height,
          project,
          segment: seg,
          localElapsed,
          timeSec: elapsedSec,
          showSubtitles,
        });
      }
      return seg;
    };

    if (segments.length > 0) {
      paintFrame(0);
    }

    recorder.start(1000);
    if (supportsManualFrame && videoTrack?.requestFrame) {
      try {
        videoTrack.requestFrame();
      } catch {
        // ignore
      }
    }

    // Schedule each character voice clip accurately on AudioContext clock
    if (audioCtx && audioDest && hasDecodedAudio) {
      if (audioCtx.state !== "running") {
        await audioCtx.resume().catch(() => {});
      }
      const baseTime = audioCtx.currentTime + 0.08;
      for (const seg of segments) {
        const buf = seg.line ? buffers.get(seg.line.id) : undefined;
        if (buf) {
          const src = audioCtx.createBufferSource();
          src.buffer = buf;
          src.connect(audioDest);
          src.start(baseTime + seg.startSec + 0.08);
          scheduledSources.push(src);
        }
      }
    }

    const startMs = performance.now();
    let lastDrawMs = startMs;

    await new Promise<void>((resolve, reject) => {
      let timerId: number | null = null;
      let settled = false;

      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        if (timerId !== null) clearTimeout(timerId);
        if (err) reject(err);
        else resolve();
      };

      abortHandler = () => finish(new Error("Cartoon export cancelled."));
      if (signal) {
        if (signal.aborted) {
          abortHandler();
          return;
        }
        signal.addEventListener("abort", abortHandler, { once: true });
      }

      const tick = () => {
        if (settled) return;
        if (signal?.aborted) {
          finish(new Error("Cartoon export cancelled."));
          return;
        }

        const nowMs = performance.now();
        const elapsedSec = (nowMs - startMs) / 1000;
        if (elapsedSec >= totalDuration) {
          emitProgress(98, "Finalizing 3D cartoon video...", true);
          finish();
          return;
        }

        if (nowMs - lastDrawMs >= frameIntervalMs - 2) {
          lastDrawMs = nowMs;
          const seg = paintFrame(elapsedSec);

          if (supportsManualFrame && videoTrack?.requestFrame) {
            try {
              videoTrack.requestFrame();
            } catch {
              // ignore
            }
          }

          const pct = Math.min(97, Math.round(14 + (elapsedSec / totalDuration) * 83));
          emitProgress(
            pct,
            seg.type === "title"
              ? "Filming 3D opening shot..."
              : `Rendering 3D scene ${seg.scene.number} of ${project.scenes.length}...`
          );
        }

        const nextDelay = Math.max(8, frameIntervalMs - (performance.now() - lastDrawMs));
        timerId = window.setTimeout(tick, nextDelay);
      };

      timerId = window.setTimeout(tick, frameIntervalMs);
    });

    if (recorder && recorder.state !== "inactive") {
      try {
        if (typeof recorder.requestData === "function") recorder.requestData();
      } catch {
        // ignore
      }
      recorder.stop();
    }

    const blob = await Promise.race([
      donePromise,
      new Promise<Blob>((_, reject) =>
        setTimeout(() => reject(new Error("Cartoon export timed out. Try 720p HD if your device is low on memory.")), 24_000)
      ),
    ]);

    if (!blob || blob.size === 0) {
      throw new Error("The exported cartoon video was empty.");
    }

    emitProgress(100, "3D cartoon video ready!", true);

    return {
      id: `cvid-${Date.now()}`,
      createdAt: Date.now(),
      format,
      durationSeconds: Math.round(totalDuration),
      mimeType: blob.type || selectedMimeType.split(";")[0] || "video/webm",
      blob,
      includesAudio: hasDecodedAudio,
    };
  } finally {
    if (signal && abortHandler) signal.removeEventListener("abort", abortHandler);
    scheduledSources.forEach((s) => {
      try {
        s.stop();
        s.disconnect();
      } catch {
        // ignore
      }
    });
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    videoStream?.getTracks().forEach((t) => t.stop());
    audioDest?.stream.getTracks().forEach((t) => t.stop());
    if (audioCtx) await audioCtx.close().catch(() => {});
    if (stage3d) stage3d.dispose();
    cleanupCanvas(canvas);
  }
}
