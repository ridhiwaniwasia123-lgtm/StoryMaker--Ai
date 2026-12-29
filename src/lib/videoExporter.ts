import { GENRE_MAP, SavedVideo, StoryProject, VideoFormat } from "../types/story";
import {
  cleanupCanvas,
  getSceneDurationSeconds,
  prepareScaledSceneImage,
  renderStoryFrame,
} from "./sceneCanvas";

import {
  getExportPreset,
  pickHighQualityMimeCandidates,
  VideoQuality,
} from "./exportQuality";

export type { VideoQuality };

export interface ExportVideoOptions {
  story: StoryProject;
  format: VideoFormat;
  quality?: VideoQuality;
  showSubtitles: boolean;
  showTitleCard: boolean;
  onProgress?: (pct: number, label: string) => void;
  signal?: AbortSignal;
}

interface CaptureTrack extends MediaStreamTrack {
  requestFrame?: () => void;
}

function createRecorderWithFallback(
  stream: MediaStream,
  hasAudio: boolean,
  videoBitsPerSecond: number,
  audioBitsPerSecond: number
): { recorder: MediaRecorder; selectedMimeType: string } {
  const candidates = pickHighQualityMimeCandidates(hasAudio);
  let lastError: unknown;

  for (const mimeType of candidates) {
    try {
      const opts: MediaRecorderOptions = { videoBitsPerSecond };
      if (mimeType) opts.mimeType = mimeType;
      if (hasAudio) opts.audioBitsPerSecond = audioBitsPerSecond;
      const recorder = new MediaRecorder(stream, opts);
      return { recorder, selectedMimeType: mimeType || recorder.mimeType || "video/webm" };
    } catch (err) {
      lastError = err;
    }
  }

  throw (lastError instanceof Error ? lastError : new Error("Could not initialize video recorder."));
}

/**
 * Decodes a data: URL directly via base64 -> Uint8Array (avoiding fetch() double-buffering),
 * falling back to fetch() only for http/blob URLs.
 */
async function decodeAudioToBuffer(
  audioCtx: AudioContext,
  url: string
): Promise<AudioBuffer | null> {
  try {
    let arrayBuffer: ArrayBuffer;
    if (url.startsWith("data:")) {
      const commaIdx = url.indexOf(",");
      if (commaIdx === -1) return null;
      const base64 = url.slice(commaIdx + 1);
      const binaryStr = atob(base64);
      const len = binaryStr.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      arrayBuffer = bytes.buffer;
    } else {
      const res = await fetch(url);
      arrayBuffer = await res.arrayBuffer();
    }
    return await audioCtx.decodeAudioData(arrayBuffer);
  } catch {
    return null;
  }
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function exportStoryVideo({
  story,
  format,
  quality = "fullhd",
  showSubtitles,
  showTitleCard,
  onProgress,
  signal,
}: ExportVideoOptions): Promise<SavedVideo> {
  if (typeof MediaRecorder === "undefined") {
    throw new Error("Video recording is not supported in this browser. Try Chrome on Android or desktop.");
  }

  // Respect exact selected resolution on ALL devices (never silently downgrade mobile Full HD!)
  const preset = getExportPreset(format, quality);
  const { width, height, fps, videoBitsPerSecond, audioBitsPerSecond } = preset;
  const frameIntervalMs = 1000 / fps;

  let canvas: HTMLCanvasElement | null = null;
  let prevFrameCanvas: HTMLCanvasElement | null = null;
  let audioCtx: AudioContext | null = null;
  let videoStream: MediaStream | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  let scaledImages: (HTMLCanvasElement | HTMLImageElement | null)[] = [];
  let decodedBuffers: (AudioBuffer | null)[] = [];
  const scheduledSources: AudioBufferSourceNode[] = [];
  let recorder: MediaRecorder | null = null;
  let abortHandler: (() => void) | null = null;

  // Throttle React progress callbacks to prevent main-thread/GC overload
  let lastProgressAt = 0;
  let lastProgressPct = -1;
  let lastProgressLabel = "";
  const emitProgress = (pct: number, label: string, force = false) => {
    const now = performance.now();
    if (
      !force &&
      label === lastProgressLabel &&
      (pct === lastProgressPct || now - lastProgressAt < 220)
    ) {
      return;
    }
    lastProgressAt = now;
    lastProgressPct = pct;
    lastProgressLabel = label;
    onProgress?.(pct, label);
  };

  try {
    emitProgress(4, "Preparing scenes and artwork...", true);

    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) {
      throw new Error("Could not initialize video canvas.");
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    // Small single-buffer scratch canvas used ONLY to snapshot the outgoing frame during crossfade
    prevFrameCanvas = document.createElement("canvas");
    prevFrameCanvas.width = width;
    prevFrameCanvas.height = height;
    const prevCtx = prevFrameCanvas.getContext("2d", { alpha: false });

    // Downscale images sequentially (avoids parallel peak RAM spikes on large Android photos)
    const defaultBackdrop = GENRE_MAP[story.genre].backdropUrl;
    scaledImages = [];
    for (let i = 0; i < story.scenes.length; i++) {
      if (signal?.aborted) throw new Error("Video export cancelled.");
      const s = story.scenes[i];
      const img = await prepareScaledSceneImage(s.imageUrl || defaultBackdrop, width, height);
      scaledImages.push(img);
      await yieldToMain();
    }

    // Set up Web Audio mixing if any scene has narration audio
    const hasAnyAudio = story.scenes.some((s) => Boolean(s.audioDataUrl));
    decodedBuffers = story.scenes.map(() => null);

    if (hasAnyAudio) {
      emitProgress(10, "Syncing voice narration audio...", true);
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
        audioDest = audioCtx.createMediaStreamDestination();
        for (let i = 0; i < story.scenes.length; i++) {
          if (signal?.aborted) throw new Error("Video export cancelled.");
          const url = story.scenes[i].audioDataUrl;
          if (url) {
            decodedBuffers[i] = await decodeAudioToBuffer(audioCtx, url);
            await yieldToMain();
          }
        }
      }
    }

    // Build timeline segments
    interface Segment {
      type: "title" | "scene";
      sceneIndex: number;
      startSec: number;
      durationSec: number;
      audioBuffer: AudioBuffer | null;
    }

    const segments: Segment[] = [];
    let cursor = 0;

    if (showTitleCard && story.scenes.length > 0) {
      segments.push({
        type: "title",
        sceneIndex: 0,
        startSec: 0,
        durationSec: 2.6,
        audioBuffer: null,
      });
      cursor += 2.6;
    }

    story.scenes.forEach((scene, idx) => {
      const buf = decodedBuffers[idx];
      const dur = buf ? buf.duration + 0.65 : getSceneDurationSeconds(scene);
      segments.push({
        type: "scene",
        sceneIndex: idx,
        startSec: cursor,
        durationSec: dur,
        audioBuffer: buf,
      });
      cursor += dur;
    });

    const totalDuration = Math.max(1, cursor);

    // Use manual requestFrame() captureStream(0) when supported so 90Hz/120Hz phones never flood encoder
    const testStream = canvas.captureStream(0);
    const firstVideoTrack = testStream.getVideoTracks()[0] as CaptureTrack | undefined;
    const supportsManualFrame = typeof firstVideoTrack?.requestFrame === "function";

    if (supportsManualFrame) {
      videoStream = testStream;
    } else {
      testStream.getTracks().forEach((t) => t.stop());
      videoStream = canvas.captureStream(fps);
    }

    const videoTrack = videoStream.getVideoTracks()[0] as CaptureTrack | undefined;
    const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    const hasDecodedAudio = Boolean(audioDest && decodedBuffers.some(Boolean));
    if (audioDest && hasDecodedAudio) {
      combinedTracks.push(...audioDest.stream.getAudioTracks());
    }
    const combinedStream = new MediaStream(combinedTracks);

    const { recorder: createdRecorder, selectedMimeType } = createRecorderWithFallback(
      combinedStream,
      hasDecodedAudio,
      videoBitsPerSecond,
      audioBitsPerSecond
    );
    recorder = createdRecorder;

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    const recordingDone = new Promise<Blob>((resolve, reject) => {
      if (!recorder) {
        reject(new Error("Video recorder unavailable."));
        return;
      }
      recorder.onstop = () => {
        const cleanType = selectedMimeType.split(";")[0] || "video/webm";
        resolve(new Blob(chunks, { type: cleanType }));
      };
      recorder.onerror = (ev) => {
        reject((ev as unknown as { error?: Error }).error || new Error("Video recording failed."));
      };
    });

    // Paint initial frame before starting MediaRecorder
    if (segments.length > 0) {
      const first = segments[0];
      renderStoryFrame({
        ctx,
        width,
        height,
        story,
        scene: story.scenes[first.sceneIndex],
        image: scaledImages[first.sceneIndex],
        progress: 0,
        timeSec: 0,
        showSubtitles,
        showSceneLabel: true,
        titleCard: first.type === "title",
      });
    }

    // Use 1000ms timeslice (4x fewer chunk allocations/GC spikes vs 250ms)
    recorder.start(1000);
    if (supportsManualFrame && videoTrack?.requestFrame) {
      try {
        videoTrack.requestFrame();
      } catch {
        // ignore
      }
    }

    // Schedule audio tracks cleanly on AudioContext clock
    if (audioCtx && audioDest && hasDecodedAudio) {
      if (audioCtx.state !== "running") {
        await audioCtx.resume().catch(() => {});
      }
      const baseAudioTime = audioCtx.currentTime + 0.08;
      for (const seg of segments) {
        if (seg.audioBuffer) {
          const src = audioCtx.createBufferSource();
          src.buffer = seg.audioBuffer;
          src.connect(audioDest);
          src.start(baseAudioTime + seg.startSec + 0.12);
          scheduledSources.push(src);
        }
      }
    }

    const startMs = performance.now();
    let lastDrawMs = startMs;
    let lastSegmentIdx = 0;

    await new Promise<void>((resolve, reject) => {
      let timerId: number | null = null;
      let settled = false;

      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
        if (err) reject(err);
        else resolve();
      };

      abortHandler = () => {
        finish(new Error("Video export cancelled."));
      };
      if (signal) {
        if (signal.aborted) {
          abortHandler();
          return;
        }
        signal.addEventListener("abort", abortHandler, { once: true });
      }

      const stepFrame = () => {
        if (settled) return;
        if (signal?.aborted) {
          finish(new Error("Video export cancelled."));
          return;
        }

        const nowMs = performance.now();
        const elapsedSec = (nowMs - startMs) / 1000;

        if (elapsedSec >= totalDuration) {
          emitProgress(98, "Finalizing video file...", true);
          finish();
          return;
        }

        // Strict frame pacing to prevent flooding encoder buffers
        if (nowMs - lastDrawMs >= frameIntervalMs - 2) {
          lastDrawMs = nowMs;

          const segIdx = segments.findIndex(
            (s) => elapsedSec >= s.startSec && elapsedSec < s.startSec + s.durationSec
          );
          const activeIdx = segIdx === -1 ? segments.length - 1 : segIdx;
          const seg = segments[activeIdx];
          const localElapsed = elapsedSec - seg.startSec;
          const progress = Math.min(1, Math.max(0, localElapsed / seg.durationSec));

          // Snapshot outgoing frame ONCE when transitioning to a new segment (avoids double-rendering scenes)
          if (activeIdx !== lastSegmentIdx && prevCtx && canvas) {
            prevCtx.drawImage(canvas, 0, 0);
            lastSegmentIdx = activeIdx;
          }

          renderStoryFrame({
            ctx,
            width,
            height,
            story,
            scene: story.scenes[seg.sceneIndex],
            image: scaledImages[seg.sceneIndex],
            progress,
            timeSec: elapsedSec,
            showSubtitles,
            showSceneLabel: true,
            titleCard: seg.type === "title",
          });

          // Cheap single-blit crossfade from snapshot of previous frame
          if (localElapsed < 0.4 && activeIdx > 0 && prevFrameCanvas) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, 1 - localElapsed / 0.4);
            ctx.drawImage(prevFrameCanvas, 0, 0);
            ctx.restore();
          }

          if (supportsManualFrame && videoTrack?.requestFrame) {
            try {
              videoTrack.requestFrame();
            } catch {
              // ignore
            }
          }

          const pct = Math.min(97, Math.round(14 + (elapsedSec / totalDuration) * 83));
          const label =
            seg.type === "title"
              ? "Recording title card..."
              : `Recording scene ${seg.sceneIndex + 1} of ${story.scenes.length}...`;
          emitProgress(pct, label);
        }

        const nextDelay = Math.max(8, frameIntervalMs - (performance.now() - lastDrawMs));
        timerId = window.setTimeout(stepFrame, nextDelay);
      };

      timerId = window.setTimeout(stepFrame, frameIntervalMs);
    });

    if (recorder && recorder.state !== "inactive") {
      try {
        if (typeof recorder.requestData === "function") {
          recorder.requestData();
        }
      } catch {
        // ignore
      }
      recorder.stop();
    }

    // Safety timeout so finalize never hangs indefinitely on mobile Chrome
    const blob = await Promise.race([
      recordingDone,
      new Promise<Blob>((_, reject) =>
        setTimeout(() => reject(new Error("Video finalization timed out. Try 720p HD if your device is low on memory.")), 24_000)
      ),
    ]);

    if (!blob || blob.size === 0) {
      throw new Error("The exported video was empty. Please try again.");
    }

    emitProgress(100, "Video ready!", true);

    return {
      id: `vid-${Date.now()}`,
      createdAt: Date.now(),
      format,
      durationSeconds: Math.round(totalDuration),
      mimeType: blob.type || selectedMimeType.split(";")[0] || "video/webm",
      blob,
      includesAudio: hasDecodedAudio,
    };
  } finally {
    if (signal && abortHandler) {
      signal.removeEventListener("abort", abortHandler);
    }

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

    if (videoStream) {
      videoStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
    }

    if (audioDest) {
      audioDest.stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
    }

    if (audioCtx) {
      await audioCtx.close().catch(() => {});
    }

    // Release temporary offscreen image canvases & buffers immediately
    scaledImages.forEach((img) => {
      if (img instanceof HTMLCanvasElement) {
        cleanupCanvas(img);
      }
    });
    scaledImages = [];
    decodedBuffers = [];

    cleanupCanvas(prevFrameCanvas);
    cleanupCanvas(canvas);
  }
}
