import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Film,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Square,
  Volume2,
} from "lucide-react";
import { GENRE_MAP, SavedVideo, StoryProject, VideoFormat } from "../types/story";
import {
  getSceneDurationSeconds,
  getTotalStoryDuration,
  loadImageCached,
  renderStoryFrame,
} from "../lib/sceneCanvas";
import { exportStoryVideo, VideoQuality } from "../lib/videoExporter";
import { getExportPreset, validateStoryExportQuality } from "../lib/exportQuality";
import { formatTimecode, safeFileName, shareFileOrDownload, triggerDownload } from "../lib/share";

interface VideoStudioViewProps {
  story: StoryProject;
  onSaveVideo: (video: SavedVideo) => Promise<void>;
  onNotify: (type: "success" | "error" | "info", text: string) => void;
  onBackToScenes: () => void;
}

export function VideoStudioView({
  story,
  onSaveVideo,
  onNotify,
  onBackToScenes,
}: VideoStudioViewProps) {
  const [format, setFormat] = useState<VideoFormat>("9:16");
  const [quality, setQuality] = useState<VideoQuality>("fullhd");
  const [imageDims, setImageDims] = useState<Array<{ w: number; h: number } | null>>([]);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [showTitleCard, setShowTitleCard] = useState(true);

  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isRendering, setIsRendering] = useState(false);
  const [renderPct, setRenderPct] = useState(0);
  const [renderStatus, setRenderStatus] = useState("");
  const [exportedVideo, setExportedVideo] = useState<SavedVideo | null>(
    story.videos?.[0] || null
  );
  const [videoObjectUrl, setVideoObjectUrl] = useState<string | null>(null);
  const [videoError, setVideoError] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const imagesRef = useRef<(HTMLImageElement | null)[]>([]);
  const rafRef = useRef<number>(0);
  const playStartRef = useRef<number>(0);
  const lastUiSyncRef = useRef<number>(0);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastAudioSceneRef = useRef<number>(-1);
  const abortRef = useRef<AbortController | null>(null);
  const elapsedRef = useRef<number>(0);

  const totalDuration = useMemo(
    () => getTotalStoryDuration(story, showTitleCard),
    [story, showTitleCard]
  );

  const segments = useMemo(() => {
    const segs: { type: "title" | "scene"; sceneIndex: number; start: number; dur: number }[] = [];
    let cursor = 0;
    if (showTitleCard && story.scenes.length > 0) {
      segs.push({ type: "title", sceneIndex: 0, start: 0, dur: 2.6 });
      cursor += 2.6;
    }
    story.scenes.forEach((s, idx) => {
      const dur = getSceneDurationSeconds(s);
      segs.push({ type: "scene", sceneIndex: idx, start: cursor, dur });
      cursor += dur;
    });
    return segs;
  }, [story, showTitleCard]);

  const narratedCount = story.scenes.filter((s) => Boolean(s.audioDataUrl)).length;
  const exportPreset = useMemo(() => getExportPreset(format, quality), [format, quality]);
  const qualityReport = useMemo(
    () =>
      validateStoryExportQuality({
        format,
        quality,
        imageWidths: imageDims,
        narratedCount,
        totalScenes: story.scenes.length,
      }),
    [format, quality, imageDims, narratedCount, story.scenes.length]
  );

  // Keep synced when switching saved stories in library
  useEffect(() => {
    setExportedVideo(story.videos?.[0] || null);
    setVideoError(false);
  }, [story.id]);

  // Mount/revoke blob URL cleanly — pause & release video decoder while rendering
  useEffect(() => {
    if (!exportedVideo || isRendering) {
      setVideoObjectUrl(null);
      return;
    }
    setVideoError(false);
    const url = URL.createObjectURL(exportedVideo.blob);
    setVideoObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [exportedVideo, isRendering]);

  const drawAtTime = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      if (!canvas || segments.length === 0) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const width = canvas.width;
      const height = canvas.height;
      const clamped = Math.min(totalDuration - 0.01, Math.max(0, t));
      const segIdx = segments.findIndex((s) => clamped >= s.start && clamped < s.start + s.dur);
      const activeIdx = segIdx === -1 ? segments.length - 1 : segIdx;
      const seg = segments[activeIdx];
      const localT = clamped - seg.start;
      const progress = Math.min(1, Math.max(0, localT / seg.dur));

      renderStoryFrame({
        ctx,
        width,
        height,
        story,
        scene: story.scenes[seg.sceneIndex],
        image: imagesRef.current[seg.sceneIndex] || null,
        progress,
        timeSec: clamped,
        showSubtitles,
        showSceneLabel: true,
        titleCard: seg.type === "title",
      });

      if (localT < 0.4 && activeIdx > 0) {
        const prev = segments[activeIdx - 1];
        renderStoryFrame({
          ctx,
          width,
          height,
          story,
          scene: story.scenes[prev.sceneIndex],
          image: imagesRef.current[prev.sceneIndex] || null,
          progress: 1,
          timeSec: clamped,
          showSubtitles,
          showSceneLabel: true,
          titleCard: prev.type === "title",
          alpha: 1 - localT / 0.4,
        });
      }
    },
    [story, segments, totalDuration, showSubtitles]
  );

  // Preload images for instant live preview
  useEffect(() => {
    let active = true;
    const defaultUrl = GENRE_MAP[story.genre].backdropUrl;
    Promise.all(story.scenes.map((s) => loadImageCached(s.imageUrl || defaultUrl))).then(
      (imgs) => {
        if (!active) return;
        imagesRef.current = imgs;
        setImageDims(imgs.map((img) => (img ? { w: img.naturalWidth, h: img.naturalHeight } : null)));
        drawAtTime(elapsedRef.current);
      }
    );
    return () => {
      active = false;
    };
  }, [story.genre, story.scenes, drawAtTime]);

  useEffect(() => {
    if (!isPlaying) {
      drawAtTime(elapsedRef.current);
    }
  }, [format, showSubtitles, showTitleCard, isPlaying, drawAtTime]);

  const stopPlayback = useCallback(() => {
    setIsPlaying(false);
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.src = "";
      activeAudioRef.current = null;
    }
    lastAudioSceneRef.current = -1;
  }, []);

  useEffect(() => {
    return () => {
      stopPlayback();
      abortRef.current?.abort();
    };
  }, [stopPlayback]);

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    // Pause exported video player if active so audio/decoders don't collide
    if (videoElRef.current && !videoElRef.current.paused) {
      videoElRef.current.pause();
    }

    const resumeFrom = elapsedRef.current >= totalDuration - 0.15 ? 0 : elapsedRef.current;
    elapsedRef.current = resumeFrom;
    setElapsedSec(resumeFrom);
    setIsPlaying(true);
    playStartRef.current = performance.now() - resumeFrom * 1000;
    lastUiSyncRef.current = 0;
    lastAudioSceneRef.current = -1;

    const tick = () => {
      const now = performance.now();
      const t = (now - playStartRef.current) / 1000;
      if (t >= totalDuration) {
        elapsedRef.current = totalDuration;
        setElapsedSec(totalDuration);
        drawAtTime(totalDuration);
        stopPlayback();
        return;
      }

      elapsedRef.current = t;
      drawAtTime(t);

      // Throttle React slider/timecode re-renders to ~10Hz for smooth mobile performance
      if (now - lastUiSyncRef.current >= 100) {
        lastUiSyncRef.current = now;
        setElapsedSec(t);
      }

      // Sync live audio during interactive preview
      const seg = segments.find((s) => t >= s.start && t < s.start + s.dur);
      if (seg && seg.type === "scene" && seg.sceneIndex !== lastAudioSceneRef.current) {
        lastAudioSceneRef.current = seg.sceneIndex;
        if (activeAudioRef.current) {
          activeAudioRef.current.pause();
          activeAudioRef.current.src = "";
          activeAudioRef.current = null;
        }
        const url = story.scenes[seg.sceneIndex].audioDataUrl;
        if (url) {
          const audio = new Audio(url);
          const offset = Math.max(0, t - seg.start);
          if (offset < 0.8) {
            audio.currentTime = offset;
          }
          activeAudioRef.current = audio;
          audio.play().catch(() => {});
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleJumpToScene = (sceneIdx: number) => {
    stopPlayback();
    const seg = segments.find((s) => s.type === "scene" && s.sceneIndex === sceneIdx);
    if (seg) {
      elapsedRef.current = seg.start + 0.05;
      setElapsedSec(seg.start + 0.05);
      drawAtTime(seg.start + 0.05);
    }
  };

  const handleExportVideo = async () => {
    stopPlayback();
    if (videoElRef.current) {
      videoElRef.current.pause();
      videoElRef.current.removeAttribute("src");
      videoElRef.current.load();
    }

    setIsRendering(true);
    setRenderPct(2);
    setRenderStatus("Preparing video studio...");
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    // Brief yield so the browser unmounts/releases the <video> decoder before opening MediaRecorder
    await new Promise((r) => setTimeout(r, 80));

    try {
      const video = await exportStoryVideo({
        story,
        format,
        quality,
        showSubtitles,
        showTitleCard,
        signal: ctrl.signal,
        onProgress: (pct, label) => {
          setRenderPct(pct);
          setRenderStatus(label);
        },
      });
      setExportedVideo(video);
      await onSaveVideo(video);
      onNotify("success", "Short video created and saved to your story!");
    } catch (err) {
      const msg = (err as Error)?.message || "Could not create video.";
      if (!/cancelled/i.test(msg)) {
        onNotify("error", msg);
      }
    } finally {
      setIsRendering(false);
      abortRef.current = null;
    }
  };

  const ext = exportedVideo?.mimeType.includes("mp4") ? "mp4" : "webm";

  return (
    <section className="max-w-7xl mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-28 md:pb-16 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E6E2DA]">
        <div>
          <p className="text-xs font-medium text-[#78716C] tabular-nums">
            Short Video Studio · {formatTimecode(totalDuration)} total ·{" "}
            {narratedCount}/{story.scenes.length} narrated
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#18181B] mt-0.5">
            {story.title}
          </h1>
        </div>
        <button
          type="button"
          onClick={onBackToScenes}
          className="min-h-[42px] px-4 rounded-lg border border-[#D6D3CB] bg-white hover:bg-[#F4F1EA] text-sm font-medium text-[#18181B] self-start sm:self-auto cursor-pointer"
        >
          Back to scenes
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Live Animated Canvas Player */}
        <div className="lg:col-span-7 flex flex-col items-center gap-4">
          <div
            className={`w-full rounded-2xl overflow-hidden bg-[#09090B] border border-[#E6E2DA] shadow-sm ${
              format === "9:16" ? "max-w-[360px] aspect-[9/16]" : "aspect-[16/9]"
            }`}
          >
            <canvas
              ref={canvasRef}
              width={format === "9:16" ? 720 : 1280}
              height={format === "9:16" ? 1280 : 720}
              className="w-full h-full object-cover"
            />
          </div>

          {/* Player Controls */}
          <div className="w-full max-w-xl p-3 rounded-xl bg-white border border-[#E6E2DA] space-y-2.5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleTogglePlay}
                disabled={isRendering}
                className="min-w-[44px] min-h-[44px] rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                aria-label={isPlaying ? "Pause preview" : "Play preview"}
              >
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
              </button>
              <button
                type="button"
                disabled={isRendering}
                onClick={() => {
                  stopPlayback();
                  elapsedRef.current = 0;
                  setElapsedSec(0);
                  drawAtTime(0);
                }}
                aria-label="Restart preview"
                className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-[#F4F1EA] text-[#57534E] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <div className="flex-1 flex flex-col gap-1">
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, totalDuration)}
                  step={0.1}
                  disabled={isRendering}
                  value={Math.min(elapsedSec, totalDuration)}
                  aria-label="Preview timeline"
                  onChange={(e) => {
                    stopPlayback();
                    const v = Number(e.target.value);
                    elapsedRef.current = v;
                    setElapsedSec(v);
                    drawAtTime(v);
                  }}
                  className="w-full accent-[#C2410C] cursor-pointer disabled:opacity-40"
                />
                <div className="flex justify-between text-[11px] font-mono text-[#78716C] tabular-nums">
                  <span>{formatTimecode(elapsedSec)}</span>
                  <span>{formatTimecode(totalDuration)}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
              {story.scenes.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={isRendering}
                  onClick={() => handleJumpToScene(idx)}
                  className="min-h-[34px] px-3 rounded-lg bg-[#F4F1EA] hover:bg-[#E6E2DA] text-xs font-medium text-[#3F3F46] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                >
                  Scene {s.number}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Video Settings & Export */}
        <div className="lg:col-span-5 space-y-5">
          <div className="p-5 md:p-6 rounded-2xl bg-white border border-[#E6E2DA] space-y-5">
            <h2 className="text-base font-semibold text-[#18181B]">Video settings</h2>

            {/* Format */}
            <div className="space-y-2">
              <label className="block text-sm font-medium text-[#57534E]">Aspect ratio</label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F4F1EA] border border-[#E6E2DA]">
                <button
                  type="button"
                  disabled={isRendering}
                  onClick={() => {
                    stopPlayback();
                    setFormat("9:16");
                  }}
                  className={`min-h-[44px] px-3 rounded-lg text-sm font-medium transition-all cursor-pointer disabled:opacity-50 ${
                    format === "9:16"
                      ? "bg-white text-[#18181B] shadow-xs"
                      : "text-[#57534E] hover:text-[#18181B]"
                  }`}
                >
                  9:16 Vertical
                </button>
                <button
                  type="button"
                  disabled={isRendering}
                  onClick={() => {
                    stopPlayback();
                    setFormat("16:9");
                  }}
                  className={`min-h-[44px] px-3 rounded-lg text-sm font-medium transition-all cursor-pointer disabled:opacity-50 ${
                    format === "16:9"
                      ? "bg-white text-[#18181B] shadow-xs"
                      : "text-[#57534E] hover:text-[#18181B]"
                  }`}
                >
                  16:9 Wide
                </button>
              </div>
              <p className="text-xs text-[#78716C]">
                {format === "9:16"
                  ? "Best for TikTok, Instagram Reels, YouTube Shorts, and WhatsApp Status."
                  : "Best for YouTube, presentations, and landscape screens."}
              </p>
            </div>

            {/* Quality */}
            <div className="space-y-2">
              <label className="block text-sm font-medium text-[#57534E]">Export quality</label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F4F1EA] border border-[#E6E2DA]">
                {(["fullhd", "hd", "standard"] as VideoQuality[]).map((q) => {
                  const label = q === "fullhd" ? "1080p Full HD" : q === "hd" ? "720p HD" : "540p Lite";
                  return (
                    <button
                      key={q}
                      type="button"
                      disabled={isRendering}
                      onClick={() => setQuality(q)}
                      className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                        quality === q
                          ? "bg-white text-[#18181B] shadow-xs"
                          : "text-[#57534E] hover:text-[#18181B]"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-[#78716C] tabular-nums">
                {exportPreset.description}
              </p>
            </div>

            {/* Pre-Export Quality Validation Check */}
            <div className="p-3.5 rounded-xl bg-[#FBF9F5] border border-[#E6E2DA] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#18181B]">Pre-export quality check</span>
                <span
                  className={`text-[11px] font-semibold ${
                    qualityReport.hasWarnings ? "text-amber-700" : "text-emerald-700"
                  }`}
                >
                  {qualityReport.hasWarnings ? "Review warnings" : "Ready in Full HD"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                {qualityReport.checks.map((ck) => (
                  <div key={ck.id} className="text-[11px] leading-snug">
                    <span className="text-[#78716C]">{ck.label}: </span>
                    <span
                      className={`font-medium tabular-nums ${
                        ck.status === "pass" ? "text-[#18181B]" : "text-amber-800"
                      }`}
                    >
                      {ck.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Toggles */}
            <div className="space-y-3 pt-1">
              <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[40px]">
                <span className="text-sm text-[#18181B]">Show burned-in subtitles</span>
                <input
                  type="checkbox"
                  disabled={isRendering}
                  checked={showSubtitles}
                  onChange={(e) => setShowSubtitles(e.target.checked)}
                  className="w-5 h-5 accent-[#C2410C] cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[40px]">
                <span className="text-sm text-[#18181B]">Include opening title card</span>
                <input
                  type="checkbox"
                  disabled={isRendering}
                  checked={showTitleCard}
                  onChange={(e) => setShowTitleCard(e.target.checked)}
                  className="w-5 h-5 accent-[#C2410C] cursor-pointer"
                />
              </label>
            </div>

            {narratedCount < story.scenes.length && (
              <div className="p-3.5 rounded-xl bg-[#F4F1EA] text-xs text-[#57534E] flex items-start gap-2.5 leading-relaxed">
                <Volume2 className="w-4 h-4 text-[#C2410C] shrink-0 mt-0.5" />
                <span>
                  {narratedCount === 0
                    ? "Tip: Go back to Scenes and generate voice narration first to include spoken audio in your video."
                    : `${story.scenes.length - narratedCount} scene(s) do not have voice narration yet. You can export now or add voices in Scenes.`}
                </span>
              </div>
            )}

            {/* Render CTA or Progress */}
            {isRendering ? (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between text-sm font-medium text-[#18181B]">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#C2410C]" />
                    {renderStatus}
                  </span>
                  <span className="tabular-nums font-mono text-xs">{renderPct}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#F4F1EA] overflow-hidden">
                  <div
                    className="h-full bg-[#C2410C] transition-all duration-150"
                    style={{ width: `${renderPct}%` }}
                  />
                </div>
                <p className="text-xs text-[#78716C]">
                  Keep this tab open while recording completes.
                </p>
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="w-full min-h-[42px] rounded-lg border border-[#D6D3CB] text-sm font-medium text-[#57534E] hover:text-[#18181B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Cancel export</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleExportVideo}
                className="w-full min-h-[50px] rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Film className="w-4 h-4" />
                <span>Create Video File</span>
              </button>
            )}
          </div>

          {/* Ready Video Output */}
          {exportedVideo && videoObjectUrl && !isRendering && (
            <div className="p-5 rounded-2xl bg-white border border-[#E6E2DA] space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#18181B]">Your exported video</h3>
                <span className="text-xs text-[#78716C] tabular-nums">
                  {exportedVideo.format} · {formatTimecode(exportedVideo.durationSeconds)} ·{" "}
                  {exportedVideo.includesAudio ? "With voice" : "Visuals"}
                </span>
              </div>

              {videoError ? (
                <div className="p-4 rounded-xl bg-[#F4F1EA] text-xs text-[#57534E] text-center">
                  Preview isn&apos;t supported for this video format on this browser, but you can still download or share the file below.
                </div>
              ) : (
                <video
                  ref={videoElRef}
                  key={videoObjectUrl}
                  src={videoObjectUrl}
                  controls
                  playsInline
                  preload="metadata"
                  onError={() => setVideoError(true)}
                  className="w-full rounded-xl bg-black max-h-[340px]"
                />
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    triggerDownload(
                      exportedVideo.blob,
                      safeFileName(story.title, exportedVideo.format.replace(":", "x"), ext)
                    );
                    onNotify("success", "Video downloaded to your device.");
                  }}
                  className="min-h-[44px] px-4 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const result = await shareFileOrDownload(
                      exportedVideo.blob,
                      safeFileName(story.title, exportedVideo.format.replace(":", "x"), ext),
                      story.title,
                      story.shareCaption
                    );
                    onNotify(
                      "success",
                      result === "shared"
                        ? "Ready to share!"
                        : "Video downloaded — share it from your gallery."
                    );
                  }}
                  className="min-h-[44px] px-4 rounded-lg border border-[#D6D3CB] bg-white hover:bg-[#F4F1EA] text-[#18181B] text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share Video</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
