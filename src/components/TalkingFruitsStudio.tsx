import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  Check,
  Clock,
  Download,
  Film,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Square,
  Trash2,
} from "lucide-react";
import {
  ACTION_LABELS,
  CAMERA_MODE_LABELS,
  CARTOON_STARTERS_EN,
  CARTOON_STARTERS_SW,
  CARTOON_STYLES,
  CartoonAction,
  CartoonCameraMode,
  CartoonDialogueLine,
  CartoonEmotion,
  CartoonProject,
  CartoonStyleId,
  EMOTION_LABELS,
  FRUIT_CHARACTERS,
  FRUIT_MAP,
  FruitId,
} from "../types/cartoon";
import { SavedVideo, StoryLanguage, VideoFormat } from "../types/story";
import {
  buildCartoonTimeline,
  extractLipSyncFromDataUrl,
  renderCartoonFrame,
} from "../lib/cartoonEngine";
import { Cartoon3DStage } from "../lib/cartoon3d/stage";
import { exportCartoonVideo } from "../lib/cartoonExporter";
import { deleteCartoon, listCartoons, saveCartoon } from "../lib/cartoonStorage";
import { formatTimecode, safeFileName, shareFileOrDownload, triggerDownload } from "../lib/share";
import {
  ExportFps,
  getExportPreset,
  inspectCartoonScenes,
  normalizeRepetitiveCartoonActions,
  RigGroundingSample,
  validateCartoonExportQuality,
  VideoQuality,
} from "../lib/exportQuality";


const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

interface TalkingFruitsStudioProps {
  onNotify: (type: "success" | "error" | "info", text: string) => void;
}

interface LineVoiceError {
  message: string;
  isRateLimit: boolean;
  status?: number;
}

class VoiceRequestError extends Error {
  status?: number;
  isRateLimit: boolean;
  retryAfterSeconds?: number;

  constructor(message: string, opts?: { status?: number; isRateLimit?: boolean; retryAfterSeconds?: number }) {
    super(message);
    this.status = opts?.status;
    this.isRateLimit = Boolean(opts?.isRateLimit);
    this.retryAfterSeconds = opts?.retryAfterSeconds;
  }
}

const CLIENT_TTS_PACING_MS = 2200;

function sleepInterruptible(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function TalkingFruitsStudio({ onNotify }: TalkingFruitsStudioProps) {
  const [subView, setSubView] = useState<"create" | "stage" | "saved">("create");

  // Builder state
  const [language, setLanguage] = useState<StoryLanguage>("en");
  const [selectedCast, setSelectedCast] = useState<FruitId[]>(["mango", "banana", "watermelon"]);
  const [styleId, setStyleId] = useState<CartoonStyleId>("tropical_beach");
  const [sceneCount, setSceneCount] = useState(3);
  const [prompt, setPrompt] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);

  // Active cartoon & saved cartoons
  const [activeCartoon, setActiveCartoon] = useState<CartoonProject | null>(null);
  const [savedCartoons, setSavedCartoons] = useState<CartoonProject[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Voice generation state (strictly sequential, free-tier safe)
  const [generatingLineId, setGeneratingLineId] = useState<string | null>(null);
  const [isGeneratingAllVoices, setIsGeneratingAllVoices] = useState(false);
  const [voiceQueueStatus, setVoiceQueueStatus] = useState("");
  const [voiceQueueDone, setVoiceQueueDone] = useState(0);
  const [voiceQueueTotal, setVoiceQueueTotal] = useState(0);
  const [lineErrors, setLineErrors] = useState<Record<string, LineVoiceError>>({});
  const [rateLimitUntil, setRateLimitUntil] = useState<number | null>(null);
  const [rateLimitNow, setRateLimitNow] = useState<number>(() => Date.now());
  const [voiceBanner, setVoiceBanner] = useState<{
    type: "rate_limit" | "error";
    message: string;
  } | null>(null);
  const [playingLineId, setPlayingLineId] = useState<string | null>(null);

  // Live animation player state
  const [format, setFormat] = useState<VideoFormat>("9:16");
  const [quality, setQuality] = useState<VideoQuality>("fullhd");
  const [fps, setFps] = useState<ExportFps>(24);
  const [groundingSamples, setGroundingSamples] = useState<RigGroundingSample[]>([]);
  const [cameraMode, setCameraMode] = useState<CartoonCameraMode>("auto");
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [showTitleCard, setShowTitleCard] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Video export state
  const [isRendering, setIsRendering] = useState(false);
  const [renderPct, setRenderPct] = useState(0);
  const [renderStatus, setRenderStatus] = useState("");
  const [exportedVideo, setExportedVideo] = useState<SavedVideo | null>(null);
  const [videoObjectUrl, setVideoObjectUrl] = useState<string | null>(null);
  const [videoError, setVideoError] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stage3dRef = useRef<Cartoon3DStage | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const rafRef = useRef<number>(0);
  const cancelAfterDrawRef = useRef<(() => void) | null>(null);
  const playStartRef = useRef<number>(0);
  const elapsedRef = useRef<number>(0);
  const lastUiSyncRef = useRef<number>(0);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastLineIdRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeCartoonRef = useRef<CartoonProject | null>(null);
  const cameraModeRef = useRef<CartoonCameraMode>("auto");
  const showSubtitlesRef = useRef<boolean>(true);
  const voiceBusyRef = useRef(false);
  const voiceStopRef = useRef(false);
  const voiceAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    activeCartoonRef.current = activeCartoon;
  }, [activeCartoon]);

  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  useEffect(() => {
    showSubtitlesRef.current = showSubtitles;
  }, [showSubtitles]);

  useEffect(() => {
    if (!rateLimitUntil) return;
    if (rateLimitUntil <= Date.now()) {
      setRateLimitUntil(null);
      return;
    }
    setRateLimitNow(Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      setRateLimitNow(now);
      if (now >= rateLimitUntil) {
        setRateLimitUntil(null);
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [rateLimitUntil]);

  const rateLimitSecondsLeft = rateLimitUntil
    ? Math.max(0, Math.ceil((rateLimitUntil - rateLimitNow) / 1000))
    : 0;

  const refreshSaved = useCallback(async () => {
    const items = await listCartoons();
    setSavedCartoons(items);
  }, []);

  useEffect(() => {
    refreshSaved();
  }, [refreshSaved]);

  const timeline = useMemo(
    () => (activeCartoon ? buildCartoonTimeline(activeCartoon, showTitleCard) : { segments: [], totalDuration: 0 }),
    [activeCartoon, showTitleCard]
  );

  // Manage blob URL for exported cartoon video safely
  useEffect(() => {
    if (!exportedVideo || isRendering) {
      setVideoObjectUrl(null);
      return;
    }
    setVideoError(false);
    const url = URL.createObjectURL(exportedVideo.blob);
    setVideoObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [exportedVideo, isRendering]);

  const stopPlayback = useCallback(() => {
    setIsPlaying(false);
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (cancelAfterDrawRef.current) {
      cancelAfterDrawRef.current();
      cancelAfterDrawRef.current = null;
    }
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.src = "";
      activeAudioRef.current = null;
    }
    lastLineIdRef.current = null;
    setPlayingLineId(null);
  }, []);

  useEffect(() => {
    return () => {
      stopPlayback();
      abortRef.current?.abort();
      voiceStopRef.current = true;
      voiceAbortRef.current?.abort();
      if (stage3dRef.current) {
        stage3dRef.current.dispose();
        stage3dRef.current = null;
      }
    };
  }, [stopPlayback]);

  // Mount/dispose the single WebGL 3D stage cleanly (disposed automatically during export to avoid 2 WebGL contexts on Android!)
  const activeCastKey = activeCartoon ? activeCartoon.cast.join(",") : "";
  const activeStyleKey = activeCartoon ? activeCartoon.styleId : "";
  const activeCartoonId = activeCartoon ? activeCartoon.id : "";

  useEffect(() => {
    if (subView !== "stage" || !activeCartoonRef.current || isRendering) {
      if (stage3dRef.current) {
        stage3dRef.current.dispose();
        stage3dRef.current = null;
      }
      return;
    }

    const w = format === "9:16" ? 720 : 1280;
    const h = format === "9:16" ? 1280 : 720;
    let stage: Cartoon3DStage | null = null;
    let groundingTimer: number | null = null;
    try {
      stage = new Cartoon3DStage(activeCartoonRef.current, w, h, { preserveDrawingBuffer: true });
      stage3dRef.current = stage;
      groundingTimer = window.setTimeout(() => {
        if (stage && stage3dRef.current === stage) {
          setGroundingSamples(stage.inspectRigGrounding());
        }
      }, 180);
    } catch {
      stage3dRef.current = null;
      setGroundingSamples([]);
    }

    return () => {
      if (groundingTimer !== null) {
        window.clearTimeout(groundingTimer);
      }
      if (stage) {
        stage.dispose();
      }
      if (stage3dRef.current === stage) {
        stage3dRef.current = null;
      }
    };
  }, [subView, activeCartoonId, activeCastKey, activeStyleKey, format, isRendering]);

  const drawAtTime = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      const proj = activeCartoonRef.current;
      if (!canvas || !proj || timeline.segments.length === 0) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const clamped = Math.min(timeline.totalDuration - 0.01, Math.max(0, t));
      const segIdx = Math.max(
        0,
        timeline.segments.findIndex((s) => clamped >= s.startSec && clamped < s.startSec + s.durationSec)
      );
      const seg = timeline.segments[segIdx] || timeline.segments[timeline.segments.length - 1];
      const prevSeg = segIdx > 0 ? timeline.segments[segIdx - 1] : null;
      const localElapsed = Math.max(0, clamped - seg.startSec);

      const stage = stage3dRef.current;
      if (stage) {
        stage.renderComposite(ctx, canvas.width, canvas.height, {
          project: proj,
          segment: seg,
          prevSegment: prevSeg,
          localElapsed,
          timeSec: clamped,
          cameraMode: cameraModeRef.current,
          showSubtitles: showSubtitlesRef.current,
        });
      } else {
        renderCartoonFrame({
          ctx,
          width: canvas.width,
          height: canvas.height,
          project: proj,
          segment: seg,
          localElapsed,
          timeSec: clamped,
          showSubtitles: showSubtitlesRef.current,
        });
      }
    },
    [timeline]
  );

  // Smooth lively idle 3D animation loop (software-WebGL safe fence pacing!)
  useEffect(() => {
    if (subView !== "stage" || !activeCartoon || isPlaying || isRendering) return;
    let cancelled = false;
    let idleRaf = 0;
    let cancelFence: (() => void) | null = null;
    const baseElapsed = elapsedRef.current;
    const loopStart = performance.now();

    const idleTick = () => {
      if (cancelled) return;
      const now = performance.now();
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      const proj = activeCartoonRef.current;
      if (canvas && ctx && proj && timeline.segments.length > 0) {
        const clamped = Math.min(timeline.totalDuration - 0.01, Math.max(0, baseElapsed));
        const segIdx = Math.max(
          0,
          timeline.segments.findIndex((s) => clamped >= s.startSec && clamped < s.startSec + s.durationSec)
        );
        const seg = timeline.segments[segIdx] || timeline.segments[timeline.segments.length - 1];
        const prevSeg = segIdx > 0 ? timeline.segments[segIdx - 1] : null;
        const liveT = baseElapsed + (now - loopStart) / 1000;
        const stage = stage3dRef.current;
        if (stage) {
          stage.renderComposite(ctx, canvas.width, canvas.height, {
            project: proj,
            segment: seg,
            prevSegment: prevSeg,
            localElapsed: Math.max(0, clamped - seg.startSec),
            timeSec: liveT,
            cameraMode: cameraModeRef.current,
            showSubtitles: showSubtitlesRef.current,
          });
          if (stage.isSoftwareGl) {
            cancelFence = stage.scheduleAfterDraw(idleTick, 90);
            return;
          }
        } else {
          renderCartoonFrame({
            ctx,
            width: canvas.width,
            height: canvas.height,
            project: proj,
            segment: seg,
            localElapsed: Math.max(0, clamped - seg.startSec),
            timeSec: liveT,
            showSubtitles: showSubtitlesRef.current,
          });
        }
      }
      idleRaf = requestAnimationFrame(idleTick);
    };

    idleRaf = requestAnimationFrame(idleTick);
    return () => {
      cancelled = true;
      if (idleRaf) cancelAnimationFrame(idleRaf);
      if (cancelFence) cancelFence();
    };
  }, [subView, activeCartoon, isPlaying, isRendering, format, showSubtitles, cameraMode, timeline]);

  const toggleCastMember = (id: FruitId) => {
    if (selectedCast.includes(id)) {
      if (selectedCast.length <= 2) {
        onNotify("info", "Pick at least 2 fruit characters so they can talk together!");
        return;
      }
      setSelectedCast(selectedCast.filter((x) => x !== id));
      return;
    }
    if (selectedCast.length >= 4) {
      onNotify("info", "Up to 4 fruit characters fit best on the stage at once.");
      return;
    }
    setSelectedCast([...selectedCast, id]);
  };

  const handleGenerateCartoon = async (e: React.FormEvent) => {
    e.preventDefault();
    stopPlayback();
    setIsGenerating(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/cartoons/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          language,
          cast: selectedCast,
          styleId,
          sceneCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not create cartoon story.");

      const now = Date.now();
      const project: CartoonProject = {
        id: `cartoon-${now}`,
        createdAt: now,
        updatedAt: now,
        title: data.title,
        tagline: data.tagline || "",
        language: data.language,
        styleId: data.styleId,
        cast: data.cast,
        promptUsed: prompt.trim(),
        scenes: data.scenes,
        videos: [],
      };
      setActiveCartoon(project);
      activeCartoonRef.current = project;
      setLineErrors({});
      setVoiceBanner(null);
      setExportedVideo(null);
      elapsedRef.current = 0;
      setElapsedSec(0);
      await saveCartoon(project);
      await refreshSaved();
      setSubView("stage");
      window.scrollTo({ top: 0, behavior: "smooth" });
      onNotify("success", "Cartoon created! Tap Generate All Voices or press Play.");
    } catch (err) {
      onNotify("error", (err as Error)?.message || "Could not generate cartoon.");
    } finally {
      setIsGenerating(false);
    }
  };

  const updateLine = (sceneId: string, lineId: string, patch: Partial<CartoonDialogueLine>) => {
    const prev = activeCartoonRef.current;
    if (prev) {
      const next: CartoonProject = {
        ...prev,
        updatedAt: Date.now(),
        scenes: prev.scenes.map((sc) =>
          sc.id !== sceneId
            ? sc
            : {
                ...sc,
                lines: sc.lines.map((ln) => (ln.id === lineId ? { ...ln, ...patch } : ln)),
              }
        ),
      };
      activeCartoonRef.current = next;
      setActiveCartoon(next);
    }
    if ("text" in patch) {
      setLineErrors((errPrev) => {
        if (!errPrev[lineId]) return errPrev;
        const copy = { ...errPrev };
        delete copy[lineId];
        return copy;
      });
    }
  };

  const applyRateLimitCooldown = (seconds: number, message: string) => {
    const safeSeconds = Math.max(5, Math.min(120, Math.ceil(seconds || 30)));
    const until = Date.now() + safeSeconds * 1000;
    setRateLimitNow(Date.now());
    setRateLimitUntil(until);
    setVoiceBanner({ type: "rate_limit", message });
  };

  const generateVoiceForLine = async (
    proj: CartoonProject,
    line: CartoonDialogueLine,
    signal?: AbortSignal
  ): Promise<{ audioDataUrl: string; audioDuration: number; lipSyncEnvelope: number[]; cached: boolean }> => {
    const fruit = line.speakerId === "narrator" ? null : FRUIT_MAP[line.speakerId];
    const voice = fruit ? fruit.voice : "Kore";
    const styleCue = fruit
      ? `${fruit.voiceStyle}, expressing ${line.emotion}`
      : "Upbeat, warm animated kids cartoon narrator";

    const res = await fetch(`${API_BASE_URL}/api/audio/narrate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        text: line.text.trim(),
        language: proj.language,
        voice,
        style: styleCue,
      }),
    });

    let data: {
      error?: string;
      code?: string;
      retryAfterSeconds?: number;
      audioBase64?: string;
      mimeType?: string;
      cached?: boolean;
    } = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }

    if (!res.ok) {
      const headerRetry = Number(res.headers.get("Retry-After"));
      const retryAfterSeconds =
        (typeof data?.retryAfterSeconds === "number" && data.retryAfterSeconds > 0
          ? data.retryAfterSeconds
          : Number.isFinite(headerRetry) && headerRetry > 0
            ? headerRetry
            : undefined);
      const rawErr = data?.error || "Voice generation failed.";
      const isRateLimit =
        res.status === 429 ||
        data?.code === "QUOTA_EXCEEDED" ||
        /429|rate limit|quota|too many requests|resource_exhausted/i.test(rawErr);

      throw new VoiceRequestError(
        isRateLimit
          ? data?.error ||
              `Free-tier rate limit reached (429). Please wait about ${retryAfterSeconds ?? 30} seconds before retrying missing audio.`
          : rawErr,
        { status: res.status, isRateLimit, retryAfterSeconds: isRateLimit ? retryAfterSeconds ?? 30 : undefined }
      );
    }

    if (!data.audioBase64) {
      throw new VoiceRequestError("Voice audio came back empty. Please retry this line.");
    }

    const audioDataUrl = `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`;
    const { duration, envelope } = await extractLipSyncFromDataUrl(audioDataUrl);
    return {
      audioDataUrl,
      audioDuration: duration,
      lipSyncEnvelope: envelope,
      cached: Boolean(data.cached),
    };
  };

  const persistLineAudio = async (
    sceneId: string,
    lineId: string,
    voiceData: { audioDataUrl: string; audioDuration: number; lipSyncEnvelope: number[] }
  ): Promise<CartoonProject | null> => {
    const base = activeCartoonRef.current;
    if (!base) return null;
    const updated: CartoonProject = {
      ...base,
      updatedAt: Date.now(),
      scenes: base.scenes.map((sc) =>
        sc.id !== sceneId
          ? sc
          : {
              ...sc,
              lines: sc.lines.map((ln) =>
                ln.id === lineId
                  ? {
                      ...ln,
                      audioDataUrl: voiceData.audioDataUrl,
                      audioDuration: voiceData.audioDuration,
                      lipSyncEnvelope: voiceData.lipSyncEnvelope,
                    }
                  : ln
              ),
            }
      ),
    };
    activeCartoonRef.current = updated;
    setActiveCartoon(updated);
    setLineErrors((prev) => {
      if (!prev[lineId]) return prev;
      const copy = { ...prev };
      delete copy[lineId];
      return copy;
    });
    await saveCartoon(updated);
    return updated;
  };

  const handleStopVoiceQueue = () => {
    voiceStopRef.current = true;
    voiceAbortRef.current?.abort();
    setVoiceQueueStatus("Stopping safely — completed audio is saved...");
  };

  const handleGenerateSingleVoice = async (
    sceneId: string,
    line: CartoonDialogueLine,
    options?: { forceRegenerate?: boolean }
  ) => {
    const current = activeCartoonRef.current;
    if (!current || voiceBusyRef.current) return;
    if (!options?.forceRegenerate && line.audioDataUrl) return;
    if (rateLimitSecondsLeft > 0) {
      onNotify("info", `Free-tier cooldown active. Wait ${rateLimitSecondsLeft}s before retrying.`);
      return;
    }
    if (!line.text.trim()) {
      onNotify("info", "Add dialogue text before generating voice audio.");
      return;
    }

    voiceBusyRef.current = true;
    voiceStopRef.current = false;
    const ctrl = new AbortController();
    voiceAbortRef.current = ctrl;
    setGeneratingLineId(line.id);
    setVoiceBanner(null);

    try {
      const voiceData = await generateVoiceForLine(current, line, ctrl.signal);
      await persistLineAudio(sceneId, line.id, voiceData);
      await refreshSaved();
      onNotify("success", "Character voice & lip-sync saved!");
    } catch (err) {
      if (ctrl.signal.aborted) {
        onNotify("info", "Voice request cancelled. Existing audio is preserved.");
        return;
      }
      const isRateLimit = err instanceof VoiceRequestError && err.isRateLimit;
      const retrySecs = err instanceof VoiceRequestError ? err.retryAfterSeconds ?? 30 : 30;
      const message = (err as Error)?.message || "Could not generate character voice.";
      setLineErrors((prev) => ({
        ...prev,
        [line.id]: {
          message,
          isRateLimit,
          status: err instanceof VoiceRequestError ? err.status : undefined,
        },
      }));
      if (isRateLimit) {
        applyRateLimitCooldown(retrySecs, message);
      } else {
        setVoiceBanner({ type: "error", message });
      }
      onNotify("error", message);
    } finally {
      setGeneratingLineId(null);
      voiceAbortRef.current = null;
      voiceBusyRef.current = false;
    }
  };

  /**
   * Generates ONLY missing (unvoiced) dialogue audio strictly sequentially,
   * one scene at a time and one line at a time, saving each clip immediately.
   */
  const handleGenerateMissingVoices = async (options?: { sceneId?: string }) => {
    const current = activeCartoonRef.current;
    if (!current || voiceBusyRef.current) return;
    if (rateLimitSecondsLeft > 0) {
      onNotify("info", `Free-tier cooldown active. Wait ${rateLimitSecondsLeft}s before retrying missing audio.`);
      return;
    }

    const queue: Array<{ sceneId: string; sceneNumber: number; line: CartoonDialogueLine; lineNumber: number }> = [];
    for (const sc of current.scenes) {
      if (options?.sceneId && sc.id !== options.sceneId) continue;
      sc.lines.forEach((ln, idx) => {
        if (!ln.audioDataUrl && ln.text.trim().length > 0) {
          queue.push({ sceneId: sc.id, sceneNumber: sc.number, line: ln, lineNumber: idx + 1 });
        }
      });
    }

    if (queue.length === 0) {
      onNotify("info", "All dialogue lines in this selection already have saved audio.");
      return;
    }

    stopPlayback();
    voiceBusyRef.current = true;
    voiceStopRef.current = false;
    const ctrl = new AbortController();
    voiceAbortRef.current = ctrl;

    setIsGeneratingAllVoices(true);
    setVoiceQueueDone(0);
    setVoiceQueueTotal(queue.length);
    setVoiceBanner(null);

    let generatedCount = 0;
    let savedAny = false;
    let hitRateLimit = false;
    let stoppedByUser = false;
    let currentItem: (typeof queue)[number] | null = null;

    try {
      for (let i = 0; i < queue.length; i++) {
        if (voiceStopRef.current || ctrl.signal.aborted) {
          stoppedByUser = true;
          break;
        }
        const item = queue[i];
        currentItem = item;
        const latestProj = activeCartoonRef.current;
        const latestLine = latestProj?.scenes
          .find((s) => s.id === item.sceneId)
          ?.lines.find((l) => l.id === item.line.id);

        if (!latestProj || !latestLine || latestLine.audioDataUrl || !latestLine.text.trim()) {
          setVoiceQueueDone(i + 1);
          continue;
        }

        setGeneratingLineId(item.line.id);
        setVoiceQueueStatus(
          `Scene ${item.sceneNumber}, line ${item.lineNumber} (${i + 1}/${queue.length})...`
        );

        const voiceData = await generateVoiceForLine(latestProj, latestLine, ctrl.signal);
        await persistLineAudio(item.sceneId, item.line.id, voiceData);
        generatedCount++;
        savedAny = true;
        setVoiceQueueDone(i + 1);

        // Free-tier sequential pacing pause before the next uncached request
        if (i < queue.length - 1 && !voiceData.cached && !voiceStopRef.current) {
          setVoiceQueueStatus(`Saved Scene ${item.sceneNumber} line. Waiting 2s for free-tier limit...`);
          await sleepInterruptible(CLIENT_TTS_PACING_MS, ctrl.signal);
        }
      }

      if (savedAny) {
        await refreshSaved();
      }

      if (stoppedByUser) {
        onNotify(
          "info",
          generatedCount > 0
            ? `Paused after saving ${generatedCount} voice clip${generatedCount === 1 ? "" : "s"}. Completed audio is preserved.`
            : "Voice generation paused. Existing audio is preserved."
        );
      } else {
        onNotify(
          "success",
          options?.sceneId
            ? `Finished voicing ${generatedCount} missing line${generatedCount === 1 ? "" : "s"} in Scene ${queue[0].sceneNumber}!`
            : `Voiced & saved ${generatedCount} missing line${generatedCount === 1 ? "" : "s"}!`
        );
      }
    } catch (err) {
      if (savedAny) {
        await refreshSaved();
      }
      if (voiceStopRef.current || ctrl.signal.aborted) {
        onNotify(
          "info",
          generatedCount > 0
            ? `Paused after saving ${generatedCount} voice clip${generatedCount === 1 ? "" : "s"}.`
            : "Voice generation paused."
        );
        return;
      }

      const failedItem = currentItem || queue[0];
      const isRateLimit = err instanceof VoiceRequestError && err.isRateLimit;
      const retrySecs = err instanceof VoiceRequestError ? err.retryAfterSeconds ?? 30 : 30;
      const rawMessage = (err as Error)?.message || "Could not generate character voice.";
      hitRateLimit = isRateLimit;

      if (failedItem) {
        setLineErrors((prev) => ({
          ...prev,
          [failedItem.line.id]: {
            message: rawMessage,
            isRateLimit,
            status: err instanceof VoiceRequestError ? err.status : undefined,
          },
        }));
      }

      const summary = isRateLimit
        ? generatedCount > 0
          ? `Rate limit reached (429). Saved ${generatedCount} new voice clip${generatedCount === 1 ? "" : "s"}. Wait ${retrySecs}s, then retry missing audio.`
          : `Free-tier rate limit reached (429). Existing audio is safe. Wait ${retrySecs}s, then retry missing audio.`
        : generatedCount > 0
          ? `Saved ${generatedCount} voice clip${generatedCount === 1 ? "" : "s"} before Scene ${failedItem?.sceneNumber ?? ""} stopped: ${rawMessage}`
          : rawMessage;

      if (hitRateLimit) {
        applyRateLimitCooldown(retrySecs, summary);
      } else {
        setVoiceBanner({ type: "error", message: summary });
      }
      onNotify("error", summary);
    } finally {
      setGeneratingLineId(null);
      setIsGeneratingAllVoices(false);
      setVoiceQueueStatus("");
      setVoiceQueueDone(0);
      setVoiceQueueTotal(0);
      voiceAbortRef.current = null;
      voiceStopRef.current = false;
      voiceBusyRef.current = false;
    }
  };

  const handleTogglePlay = () => {
    if (!activeCartoon) return;
    if (isPlaying) {
      stopPlayback();
      return;
    }
    if (videoElRef.current && !videoElRef.current.paused) {
      videoElRef.current.pause();
    }

    const startAt = elapsedRef.current >= timeline.totalDuration - 0.15 ? 0 : elapsedRef.current;
    elapsedRef.current = startAt;
    setElapsedSec(startAt);
    setIsPlaying(true);
    playStartRef.current = performance.now() - startAt * 1000;
    lastUiSyncRef.current = 0;
    lastLineIdRef.current = null;

    const tick = () => {
      const now = performance.now();
      const t = (now - playStartRef.current) / 1000;
      if (t >= timeline.totalDuration) {
        elapsedRef.current = timeline.totalDuration;
        setElapsedSec(timeline.totalDuration);
        drawAtTime(timeline.totalDuration);
        stopPlayback();
        return;
      }

      elapsedRef.current = t;
      drawAtTime(t);

      if (now - lastUiSyncRef.current >= 100) {
        lastUiSyncRef.current = now;
        setElapsedSec(t);
      }

      const seg = timeline.segments.find((s) => t >= s.startSec && t < s.startSec + s.durationSec);
      const lineId = seg?.line?.id || null;
      if (lineId !== lastLineIdRef.current) {
        lastLineIdRef.current = lineId;
        if (activeAudioRef.current) {
          activeAudioRef.current.pause();
          activeAudioRef.current.src = "";
          activeAudioRef.current = null;
        }
        setPlayingLineId(lineId);
        if (seg?.line?.audioDataUrl) {
          const audio = new Audio(seg.line.audioDataUrl);
          activeAudioRef.current = audio;
          audio.play().catch(() => {});
        }
      }

      if (stage3dRef.current?.isSoftwareGl) {
        cancelAfterDrawRef.current = stage3dRef.current.scheduleAfterDraw(tick, 45);
      } else {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handlePlaySingleLine = (line: CartoonDialogueLine) => {
    if (!line.audioDataUrl) return;
    stopPlayback();
    const audio = new Audio(line.audioDataUrl);
    activeAudioRef.current = audio;
    setPlayingLineId(line.id);
    audio.onended = () => setPlayingLineId(null);
    audio.onerror = () => setPlayingLineId(null);
    audio.play().catch(() => setPlayingLineId(null));
  };

  const handleExportVideo = async () => {
    if (!activeCartoon) return;
    stopPlayback();
    if (videoElRef.current) {
      videoElRef.current.pause();
      videoElRef.current.removeAttribute("src");
      videoElRef.current.load();
    }

    setIsRendering(true);
    setRenderPct(4);
    setRenderStatus("Preparing cartoon studio...");
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    await new Promise((r) => setTimeout(r, 80));

    try {
      const video = await exportCartoonVideo({
        project: activeCartoon,
        format,
        quality,
        fps,
        cameraMode,
        showSubtitles,
        showTitleCard,
        signal: ctrl.signal,
        onProgress: (pct, label) => {
          setRenderPct(pct);
          setRenderStatus(label);
        },
      });
      setExportedVideo(video);
      const baseForSave = activeCartoonRef.current || activeCartoon;
      const updated: CartoonProject = {
        ...baseForSave,
        updatedAt: Date.now(),
        videos: [video, ...(baseForSave.videos || [])].slice(0, 3),
      };
      activeCartoonRef.current = updated;
      setActiveCartoon(updated);
      await saveCartoon(updated);
      await refreshSaved();
      onNotify("success", "Cartoon video created and saved!");
    } catch (err) {
      const msg = (err as Error)?.message || "Could not export cartoon video.";
      if (!/cancelled/i.test(msg)) onNotify("error", msg);
    } finally {
      setIsRendering(false);
      abortRef.current = null;
    }
  };

  const handleSaveActive = async () => {
    if (!activeCartoon) return;
    await saveCartoon(activeCartoon);
    await refreshSaved();
    onNotify("success", "Cartoon saved offline on this device.");
  };

  const totalLines = activeCartoon
    ? activeCartoon.scenes.reduce((sum, s) => sum + s.lines.length, 0)
    : 0;
  const voicedLines = activeCartoon
    ? activeCartoon.scenes.reduce(
        (sum, s) => sum + s.lines.filter((l) => Boolean(l.audioDataUrl)).length,
        0
      )
    : 0;
  const missingLines = activeCartoon
    ? activeCartoon.scenes.reduce(
        (sum, s) => sum + s.lines.filter((l) => !l.audioDataUrl && l.text.trim().length > 0).length,
        0
      )
    : 0;
  const failedLinesCount = activeCartoon
    ? activeCartoon.scenes.reduce(
        (sum, s) => sum + s.lines.filter((l) => !l.audioDataUrl && Boolean(lineErrors[l.id])).length,
        0
      )
    : 0;
  const handleFixRepetitiveActions = async () => {
    if (!activeCartoon) return;
    const { project: fixed, fixedCount } = normalizeRepetitiveCartoonActions(activeCartoon);
    if (fixedCount === 0) {
      onNotify("info", "All scene actions already look natural and varied.");
      return;
    }
    activeCartoonRef.current = fixed;
    setActiveCartoon(fixed);
    await saveCartoon(fixed);
    await refreshSaved();
    onNotify(
      "success",
      `Refined ${fixedCount} repetitive or unmotivated action${fixedCount === 1 ? "" : "s"} while keeping all voices & dialogue.`
    );
  };

  const isVoiceBusy = isGeneratingAllVoices || generatingLineId !== null;
  const exportPreset = useMemo(() => getExportPreset(format, quality, fps), [format, quality, fps]);
  const qualityReport = useMemo(
    () =>
      validateCartoonExportQuality({
        format,
        quality,
        fps,
        voicedCount: voicedLines,
        totalLines,
      }),
    [format, quality, fps, voicedLines, totalLines]
  );
  const sceneQc = useMemo(
    () => (activeCartoon ? inspectCartoonScenes(activeCartoon, groundingSamples) : null),
    [activeCartoon, groundingSamples]
  );

  const starters = language === "sw" ? CARTOON_STARTERS_SW : CARTOON_STARTERS_EN;
  const ext = exportedVideo?.mimeType.includes("mp4") ? "mp4" : "webm";

  return (
    <section className="max-w-7xl mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-28 md:pb-16 space-y-6">
      {/* Studio Sub-Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E6E2DA]">
        <div>
          <p className="text-xs font-medium text-[#78716C]">
            Talking Fruits Cartoon Studio · Cinematic 3D PBR &amp; Lip-Sync Short Films
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#18181B] mt-0.5">
            {subView === "stage" && activeCartoon
              ? activeCartoon.title
              : "Direct 3D talking fruit films."}
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F4F1EA] border border-[#E6E2DA] self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              stopPlayback();
              setSubView("create");
            }}
            className={`min-h-[40px] px-3.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subView === "create"
                ? "bg-white text-[#18181B] shadow-xs"
                : "text-[#57534E] hover:text-[#18181B]"
            }`}
          >
            New Cartoon
          </button>
          <button
            type="button"
            disabled={!activeCartoon}
            onClick={() => setSubView("stage")}
            className={`min-h-[40px] px-3.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              subView === "stage"
                ? "bg-white text-[#18181B] shadow-xs"
                : "text-[#57534E] hover:text-[#18181B]"
            }`}
          >
            Stage &amp; Video
          </button>
          <button
            type="button"
            onClick={() => {
              stopPlayback();
              setSubView("saved");
            }}
            className={`min-h-[40px] px-3.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subView === "saved"
                ? "bg-white text-[#18181B] shadow-xs"
                : "text-[#57534E] hover:text-[#18181B]"
            }`}
          >
            Saved ({savedCartoons.length})
          </button>
        </div>
      </div>

      {/* ================= BUILDER VIEW ================= */}
      {subView === "create" && (
        <form onSubmit={handleGenerateCartoon} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-6">
            {/* Language */}
            <div className="space-y-2">
              <label className="block text-sm font-semibold text-[#18181B]">
                1. Dialogue &amp; voice language
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#F4F1EA] rounded-xl border border-[#E6E2DA] max-w-sm">
                <button
                  type="button"
                  onClick={() => setLanguage("en")}
                  className={`min-h-[44px] px-4 rounded-lg text-sm font-medium cursor-pointer ${
                    language === "en" ? "bg-white text-[#18181B] shadow-xs" : "text-[#57534E]"
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage("sw")}
                  className={`min-h-[44px] px-4 rounded-lg text-sm font-medium cursor-pointer ${
                    language === "sw" ? "bg-white text-[#18181B] shadow-xs" : "text-[#57534E]"
                  }`}
                >
                  Kiswahili
                </button>
              </div>
            </div>

            {/* 3D Fruit Character Picker */}
            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <label className="text-sm font-semibold text-[#18181B]">
                  2. Choose your talking fruits (2 to 4)
                </label>
                <span className="text-xs text-[#78716C] tabular-nums">
                  {selectedCast.length} selected
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {FRUIT_CHARACTERS.map((f) => {
                  const selected = selectedCast.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => toggleCastMember(f.id)}
                      className={`group rounded-2xl overflow-hidden text-left border-2 transition-all bg-white cursor-pointer ${
                        selected
                          ? "border-[#C2410C] shadow-sm"
                          : "border-[#E6E2DA] hover:border-[#D6D3CB]"
                      }`}
                    >
                      <div className="relative aspect-square overflow-hidden bg-[#FEF3C7]">
                        <img
                          src={f.portraitUrl}
                          alt={`${f.nameEn} 3D cartoon character`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        {selected && (
                          <span className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-[#C2410C] text-white flex items-center justify-center shadow-sm">
                            <Check className="w-4 h-4" strokeWidth={2.5} />
                          </span>
                        )}
                      </div>
                      <div className="p-3">
                        <p className="text-sm font-semibold text-[#18181B] leading-tight">
                          {language === "sw" ? f.nameSw : f.nameEn}
                        </p>
                        <p className="text-[11px] text-[#78716C] mt-0.5 line-clamp-1">
                          {f.personality}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cartoon World & Story Length */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-sm font-semibold text-[#18181B]">
                  3. Cartoon world style
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {CARTOON_STYLES.map((st) => {
                    const active = styleId === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setStyleId(st.id)}
                        className={`min-h-[52px] px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? "border-[#C2410C] bg-[#FFEDD5]/60 text-[#9A3412]"
                            : "border-[#E6E2DA] bg-white text-[#18181B] hover:bg-[#F4F1EA]"
                        }`}
                      >
                        <p className="text-xs font-semibold leading-tight">
                          {language === "sw" ? st.swLabel : st.label}
                        </p>
                        <p className="text-[11px] text-[#78716C] mt-0.5 line-clamp-1">
                          {st.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="cartoon-length" className="block text-sm font-semibold text-[#18181B]">
                  4. Cartoon length
                </label>
                <select
                  id="cartoon-length"
                  value={sceneCount}
                  onChange={(e) => setSceneCount(Number(e.target.value))}
                  className="w-full min-h-[52px] px-3 rounded-xl border border-[#D6D3CB] bg-white text-sm text-[#18181B]"
                >
                  <option value={3}>3 scenes · Quick comedy (~30s)</option>
                  <option value={4}>4 scenes · Full mini-episode (~42s)</option>
                  <option value={5}>5 scenes · Extended cartoon (~55s)</option>
                </select>
                <p className="text-xs text-[#78716C]">
                  Each scene includes 3 lively spoken lines with walking, dancing, laughing &amp; lip-sync.
                </p>
              </div>
            </div>

            {/* Prompt */}
            <div className="space-y-2">
              <label htmlFor="cartoon-idea" className="block text-sm font-semibold text-[#18181B]">
                5. What funny adventure should happen?
              </label>
              <textarea
                id="cartoon-idea"
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  language === "sw"
                    ? "Mfano: Ndizi anafundisha Tikiti kucheza ngoma lakini anateleza..."
                    : "Example: Banana tries to teach Watermelon how to dance and slips on his peel..."
                }
                className="w-full p-3.5 rounded-xl border border-[#D6D3CB] bg-white text-[15px] text-[#18181B] placeholder:text-[#A8A29E] resize-none"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {starters.slice(0, 2).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setPrompt(s)}
                    className="text-left px-3 py-2 rounded-lg border border-[#E6E2DA] bg-[#F4F1EA]/70 hover:bg-[#F4F1EA] text-xs text-[#57534E] hover:text-[#18181B] cursor-pointer leading-snug"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={isGenerating}
              className="w-full sm:w-auto min-h-[52px] px-8 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-70"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>
                    {language === "sw" ? "Inatengeneza katuni..." : "Writing your cartoon..."}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {language === "sw" ? "Tengeneza Katuni" : "Create Cartoon Story"}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>

          {/* Right: Cast Summary & Honest Capability Note */}
          <aside className="lg:col-span-5 rounded-2xl bg-white border border-[#E6E2DA] p-5 md:p-6 space-y-5">
            <h2 className="font-display text-xl font-semibold text-[#18181B]">
              Your cartoon cast
            </h2>
            <div className="space-y-2.5">
              {selectedCast.map((id) => {
                const f = FRUIT_MAP[id];
                return (
                  <div
                    key={id}
                    className="flex items-center gap-3 p-2.5 rounded-xl bg-[#FBF9F5] border border-[#E6E2DA]"
                  >
                    <img
                      src={f.portraitUrl}
                      alt={f.nameEn}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#18181B]">
                        {f.nameEn} · {f.nameSw}
                      </p>
                      <p className="text-xs text-[#78716C] truncate">
                        Voice: {f.voice} · {f.personality}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-4 border-t border-[#E6E2DA] space-y-2 text-xs text-[#57534E] leading-relaxed">
              <p className="font-semibold text-[#18181B]">Rendering engine &amp; video note</p>
              <p>
                This studio renders real-time 3D WebGL2 (Three.js) across 6 procedural PBR sets (Kitchen, Tropical Beach, Fruit Market, Modern Café, City Plaza, Party Disco) with articulated fingers, corneal eye reflections, smooth interpolated lip-sync, zero fog/haze, and true 1080p Full HD 24/30fps export—free on your device.
              </p>
              <p className="text-[#78716C]">
                True path-traced or AI-generated theatrical movie clips (using <span className="font-mono">gemini-omni-1.2-flash</span> / Veo) require a paid Gemini API key with video billing enabled. Until then, this upgraded on-device 3D engine delivers genuine articulated animation without extra charges.
              </p>
            </div>
          </aside>
        </form>
      )}

      {/* ================= STAGE & VIDEO VIEW ================= */}
      {subView === "stage" && activeCartoon && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Live Animated Cartoon Stage */}
            <div className="lg:col-span-7 flex flex-col items-center gap-4">
              <div
                className={`w-full rounded-2xl overflow-hidden bg-[#18181B] border border-[#E6E2DA] shadow-sm ${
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

              <div className="w-full max-w-xl p-3 rounded-xl bg-white border border-[#E6E2DA] space-y-2.5">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={isRendering}
                    onClick={handleTogglePlay}
                    className="min-w-[44px] min-h-[44px] rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                    aria-label={isPlaying ? "Pause cartoon" : "Play cartoon"}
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
                    aria-label="Restart cartoon"
                    className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-[#F4F1EA] text-[#57534E] flex items-center justify-center cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <div className="flex-1 flex flex-col gap-1">
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, timeline.totalDuration)}
                      step={0.1}
                      disabled={isRendering}
                      value={Math.min(elapsedSec, timeline.totalDuration)}
                      onChange={(e) => {
                        stopPlayback();
                        const v = Number(e.target.value);
                        elapsedRef.current = v;
                        setElapsedSec(v);
                        drawAtTime(v);
                      }}
                      className="w-full accent-[#C2410C] cursor-pointer"
                    />
                    <div className="flex justify-between text-[11px] font-mono text-[#78716C] tabular-nums">
                      <span>{formatTimecode(elapsedSec)}</span>
                      <span>{formatTimecode(timeline.totalDuration)}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {activeCartoon.scenes.map((sc, sIdx) => (
                      <button
                        key={sc.id}
                        type="button"
                        disabled={isRendering}
                        onClick={() => {
                          stopPlayback();
                          const firstSeg = timeline.segments.find(
                            (seg) => seg.type === "line" && seg.sceneIndex === sIdx
                          );
                          if (firstSeg) {
                            elapsedRef.current = firstSeg.startSec + 0.05;
                            setElapsedSec(firstSeg.startSec + 0.05);
                            drawAtTime(firstSeg.startSec + 0.05);
                          }
                        }}
                        className="min-h-[34px] px-3 rounded-lg bg-[#F4F1EA] hover:bg-[#E6E2DA] text-xs font-medium text-[#3F3F46] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Scene {sc.number}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-[#F4F1EA]">
                    {(Object.keys(CAMERA_MODE_LABELS) as CartoonCameraMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        disabled={isRendering}
                        onClick={() => {
                          setCameraMode(mode);
                          cameraModeRef.current = mode;
                          drawAtTime(elapsedRef.current);
                        }}
                        className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          cameraMode === mode
                            ? "bg-[#18181B] text-white"
                            : "bg-[#FBF9F5] border border-[#E6E2DA] text-[#57534E] hover:text-[#18181B]"
                        }`}
                      >
                        {CAMERA_MODE_LABELS[mode]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Voice Acting & Export Controls */}
            <div className="lg:col-span-5 space-y-5">
              <div className="p-5 rounded-2xl bg-white border border-[#E6E2DA] space-y-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-base font-semibold text-[#18181B]">Voices &amp; export</h2>
                  <span className="text-xs text-[#78716C] tabular-nums">
                    {voicedLines}/{totalLines} voiced
                    {failedLinesCount > 0 ? ` · ${failedLinesCount} failed` : ""}
                  </span>
                </div>

                {voiceBanner && (rateLimitSecondsLeft > 0 || missingLines > 0) && (
                  <div
                    role="alert"
                    className={`p-3 rounded-xl border text-xs leading-relaxed space-y-2 ${
                      voiceBanner.type === "rate_limit" || rateLimitSecondsLeft > 0
                        ? "bg-amber-50 border-amber-200 text-amber-950"
                        : "bg-red-50 border-red-200 text-red-900"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {voiceBanner.type === "rate_limit" || rateLimitSecondsLeft > 0 ? (
                        <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                      )}
                      <p>
                        {rateLimitSecondsLeft > 0
                          ? `Rate limit reached (429). Your ${voicedLines} completed clip${voicedLines === 1 ? "" : "s"} are saved. Wait ${rateLimitSecondsLeft}s before retrying missing audio.`
                          : voiceBanner.message}
                      </p>
                    </div>
                  </div>
                )}

                {isGeneratingAllVoices ? (
                  <div className="p-3 rounded-xl bg-[#F4F1EA] border border-[#E6E2DA] space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#18181B]">
                      <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C2410C] shrink-0" />
                        <span className="truncate">{voiceQueueStatus || "Recording voices sequentially..."}</span>
                      </span>
                      <span className="font-mono tabular-nums shrink-0">
                        {voiceQueueDone}/{voiceQueueTotal}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#E6E2DA] overflow-hidden">
                      <div
                        className="h-full bg-[#C2410C] transition-all duration-200"
                        style={{
                          width: `${voiceQueueTotal > 0 ? Math.round((voiceQueueDone / voiceQueueTotal) * 100) : 0}%`,
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleStopVoiceQueue}
                      className="w-full min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white hover:bg-[#FBF9F5] text-xs font-medium text-[#18181B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Square className="w-3 h-3" />
                      <span>Stop &amp; Keep Completed Audio</span>
                    </button>
                  </div>
                ) : missingLines > 0 ? (
                  <button
                    type="button"
                    disabled={isVoiceBusy || isRendering || rateLimitSecondsLeft > 0}
                    onClick={() => handleGenerateMissingVoices()}
                    className="w-full min-h-[46px] rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {rateLimitSecondsLeft > 0 ? (
                      <>
                        <Clock className="w-4 h-4" />
                        <span>Wait {rateLimitSecondsLeft}s to Retry Missing ({missingLines})</span>
                      </>
                    ) : failedLinesCount > 0 ? (
                      <>
                        <RotateCcw className="w-4 h-4" />
                        <span>Retry Missing Audio ({missingLines})</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-4 h-4" />
                        <span>
                          {voicedLines > 0
                            ? `Voice Remaining Lines (${missingLines})`
                            : `Generate Missing Voices (${missingLines})`}
                        </span>
                      </>
                    )}
                  </button>
                ) : (
                  <div className="min-h-[44px] px-3.5 rounded-xl bg-[#F4F1EA] border border-[#E6E2DA] flex items-center justify-center gap-2 text-xs font-medium text-[#3F3F46]">
                    <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>All {totalLines} dialogue lines voiced &amp; saved locally</span>
                  </div>
                )}

                <p className="text-[11px] text-[#78716C] leading-snug">
                  Generates one scene at a time sequentially to protect your free-tier quota. Saved audio is never overwritten.
                </p>

                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F4F1EA] border border-[#E6E2DA]">
                  <button
                    type="button"
                    disabled={isRendering}
                    onClick={() => {
                      stopPlayback();
                      setFormat("9:16");
                    }}
                    className={`min-h-[40px] rounded-lg text-xs font-medium cursor-pointer ${
                      format === "9:16" ? "bg-white text-[#18181B] shadow-xs" : "text-[#57534E]"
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
                    className={`min-h-[40px] rounded-lg text-xs font-medium cursor-pointer ${
                      format === "16:9" ? "bg-white text-[#18181B] shadow-xs" : "text-[#57534E]"
                    }`}
                  >
                    16:9 Wide
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F4F1EA] border border-[#E6E2DA]">
                    {(["fullhd", "hd", "standard"] as VideoQuality[]).map((q) => {
                      const label = q === "fullhd" ? "1080p Full HD" : q === "hd" ? "720p HD" : "540p Lite";
                      return (
                        <button
                          key={q}
                          type="button"
                          disabled={isRendering}
                          onClick={() => setQuality(q)}
                          className={`min-h-[38px] px-2 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                            quality === q ? "bg-white text-[#18181B] shadow-xs" : "text-[#57534E] hover:text-[#18181B]"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F4F1EA] border border-[#E6E2DA]">
                    {([24, 30] as ExportFps[]).map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        disabled={isRendering}
                        onClick={() => setFps(rate)}
                        className={`min-h-[34px] px-2 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                          fps === rate ? "bg-white text-[#18181B] shadow-xs" : "text-[#57534E] hover:text-[#18181B]"
                        }`}
                      >
                        {rate} FPS {rate === 24 ? "· Film" : "· Smooth"}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-[#78716C] tabular-nums">
                    {exportPreset.description}
                  </p>
                </div>

                {/* Pre-Export Quality Validation Check */}
                <div className="p-3 rounded-xl bg-[#FBF9F5] border border-[#E6E2DA] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#18181B]">
                      Pre-export quality check
                    </span>
                    <span
                      className={`text-[10px] font-semibold ${
                        qualityReport.hasWarnings ? "text-amber-700" : "text-emerald-700"
                      }`}
                    >
                      {qualityReport.hasWarnings ? "Review warnings" : "Ready in Full HD"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                    {qualityReport.checks.map((ck) => (
                      <div key={ck.id} className="text-[10px] leading-snug">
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

                {/* Real Per-Scene Quality Control Inspector */}
                {sceneQc && (
                  <div className="p-3 rounded-xl bg-[#FBF9F5] border border-[#E6E2DA] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#18181B]">
                        Scene quality control
                      </span>
                      <span
                        className={`text-[10px] font-semibold tabular-nums ${
                          sceneQc.flaggedScenes > 0 ? "text-amber-700" : "text-emerald-700"
                        }`}
                      >
                        {sceneQc.passedScenes}/{sceneQc.totalScenes} passed
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {sceneQc.perScene.map((s) => (
                        <span
                          key={s.sceneId}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-medium tabular-nums ${
                            s.status === "error"
                              ? "bg-red-100 text-red-800"
                              : s.status === "warn"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          S{s.sceneNumber}: {s.status === "pass" ? "OK" : `${s.issues.length} note${s.issues.length === 1 ? "" : "s"}`}
                        </span>
                      ))}
                    </div>

                    {sceneQc.issues.length > 0 && (
                      <ul className="space-y-1 text-[10px] text-[#57534E] leading-snug max-h-28 overflow-y-auto">
                        {sceneQc.issues.slice(0, 6).map((iss) => (
                          <li key={iss.id} className={iss.severity === "error" ? "text-red-800" : ""}>
                            <span className="font-semibold text-[#18181B]">S{iss.sceneNumber}:</span> {iss.message}
                          </li>
                        ))}
                        {sceneQc.issues.length > 6 && (
                          <li className="text-[#78716C]">+{sceneQc.issues.length - 6} more scene note(s)</li>
                        )}
                      </ul>
                    )}

                    {sceneQc.fixableActionCount > 0 && (
                      <button
                        type="button"
                        disabled={isRendering}
                        onClick={handleFixRepetitiveActions}
                        className="w-full min-h-[34px] rounded-lg border border-[#D6D3CB] bg-white hover:bg-[#F4F1EA] text-[11px] font-semibold text-[#18181B] cursor-pointer disabled:opacity-50"
                      >
                        Fix Repetitive Actions ({sceneQc.fixableActionCount})
                      </button>
                    )}
                  </div>
                )}

                <div className="space-y-2 text-sm">
                  <label className="flex items-center justify-between cursor-pointer min-h-[36px]">
                    <span className="text-[#18181B]">Subtitles (Shorts / Reels)</span>
                    <input
                      type="checkbox"
                      checked={showSubtitles}
                      onChange={(e) => setShowSubtitles(e.target.checked)}
                      className="w-5 h-5 accent-[#C2410C]"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer min-h-[36px]">
                    <span className="text-[#18181B]">Opening title card</span>
                    <input
                      type="checkbox"
                      checked={showTitleCard}
                      onChange={(e) => setShowTitleCard(e.target.checked)}
                      className="w-5 h-5 accent-[#C2410C]"
                    />
                  </label>
                </div>

                {isRendering ? (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-xs font-medium text-[#18181B]">
                      <span className="inline-flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C2410C]" />
                        {renderStatus}
                      </span>
                      <span className="font-mono tabular-nums">{renderPct}%</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#F4F1EA] overflow-hidden">
                      <div
                        className="h-full bg-[#C2410C] transition-all duration-150"
                        style={{ width: `${renderPct}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="w-full min-h-[40px] rounded-lg border border-[#D6D3CB] text-xs font-medium text-[#57534E] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>Cancel export</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={handleExportVideo}
                      className="min-h-[48px] px-4 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Film className="w-4 h-4" />
                      <span>Export Video</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveActive}
                      className="min-h-[48px] px-4 rounded-xl border border-[#D6D3CB] bg-white hover:bg-[#F4F1EA] text-[#18181B] text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Bookmark className="w-4 h-4" />
                      <span>Save Cartoon</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Exported Video Preview */}
              {exportedVideo && videoObjectUrl && !isRendering && (
                <div className="p-5 rounded-2xl bg-white border border-[#E6E2DA] space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#18181B]">Finished cartoon video</h3>
                    <span className="text-xs text-[#78716C] tabular-nums">
                      {exportedVideo.format} · {formatTimecode(exportedVideo.durationSeconds)}
                    </span>
                  </div>
                  {videoError ? (
                    <div className="p-3.5 rounded-xl bg-[#F4F1EA] text-xs text-[#57534E] text-center">
                      Preview isn&apos;t supported for this format here—download or share it below!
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
                      className="w-full rounded-xl bg-black max-h-[320px]"
                    />
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        triggerDownload(
                          exportedVideo.blob,
                          safeFileName(activeCartoon.title, "cartoon", ext)
                        );
                        onNotify("success", "Cartoon video downloaded!");
                      }}
                      className="min-h-[42px] px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await shareFileOrDownload(
                          exportedVideo.blob,
                          safeFileName(activeCartoon.title, "cartoon", ext),
                          activeCartoon.title,
                          activeCartoon.tagline
                        );
                        onNotify("success", r === "shared" ? "Ready to share!" : "Downloaded!");
                      }}
                      className="min-h-[42px] px-3 rounded-lg border border-[#D6D3CB] bg-white hover:bg-[#F4F1EA] text-[#18181B] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Interactive Dialogue & Action Script Editor */}
          <div className="space-y-4">
            <h2 className="font-display text-xl font-semibold text-[#18181B]">
              Cartoon script &amp; actions
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeCartoon.scenes.map((scene) => {
                const sceneVoiced = scene.lines.filter((l) => Boolean(l.audioDataUrl)).length;
                const sceneMissing = scene.lines.filter(
                  (l) => !l.audioDataUrl && l.text.trim().length > 0
                ).length;
                const sceneFailedLines = scene.lines.filter(
                  (l) => !l.audioDataUrl && Boolean(lineErrors[l.id])
                );
                const sceneHasError = sceneFailedLines.length > 0;
                const sceneIsRateLimited = sceneFailedLines.some((l) => lineErrors[l.id]?.isRateLimit);
                return (
                <div
                  key={scene.id}
                  className={`p-4 rounded-2xl bg-white border space-y-3 ${
                    sceneHasError ? "border-amber-300" : "border-[#E6E2DA]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-[#78716C] tabular-nums">
                        Scene {scene.number} · {sceneVoiced}/{scene.lines.length} voiced
                      </p>
                      <h3 className="font-display text-base font-semibold text-[#18181B] truncate">
                        {scene.heading}
                      </h3>
                    </div>

                    {sceneMissing > 0 && (
                      <button
                        type="button"
                        disabled={isVoiceBusy || isRendering || rateLimitSecondsLeft > 0}
                        onClick={() => handleGenerateMissingVoices({ sceneId: scene.id })}
                        className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                          sceneHasError
                            ? "bg-amber-100 hover:bg-amber-200 text-amber-950"
                            : "bg-[#F4F1EA] hover:bg-[#E6E2DA] text-[#18181B]"
                        }`}
                      >
                        {rateLimitSecondsLeft > 0 ? (
                          <>
                            <Clock className="w-3 h-3" />
                            <span>{rateLimitSecondsLeft}s</span>
                          </>
                        ) : sceneHasError ? (
                          <>
                            <RotateCcw className="w-3 h-3" />
                            <span>Retry Scene</span>
                          </>
                        ) : (
                          <>
                            <Mic className="w-3 h-3 text-[#C2410C]" />
                            <span>Voice Scene</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {sceneHasError && (
                    <p className="text-[11px] leading-snug px-2.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-950">
                      {sceneIsRateLimited
                        ? rateLimitSecondsLeft > 0
                          ? `Rate limit (429) on ${sceneFailedLines.length} line${sceneFailedLines.length === 1 ? "" : "s"}. Wait ${rateLimitSecondsLeft}s, then tap Retry Scene.`
                          : `Rate limit (429) stopped this scene. Tap Retry Scene to finish missing audio.`
                        : `${sceneFailedLines.length} line${sceneFailedLines.length === 1 ? "" : "s"} failed. Tap Retry Scene to try again.`}
                    </p>
                  )}

                  <div className="space-y-3">
                    {scene.lines.map((line) => {
                      const fruit = line.speakerId === "narrator" ? null : FRUIT_MAP[line.speakerId];
                      const isLineLoading = generatingLineId === line.id;
                      const lineErr = !line.audioDataUrl ? lineErrors[line.id] : undefined;
                      return (
                        <div
                          key={line.id}
                          className={`p-3 rounded-xl bg-[#FBF9F5] border space-y-2 ${
                            lineErr ? "border-amber-300" : "border-[#E6E2DA]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {fruit && (
                                <img
                                  src={fruit.portraitUrl}
                                  alt={fruit.nameEn}
                                  referrerPolicy="no-referrer"
                                  className="w-7 h-7 rounded-full object-cover shrink-0"
                                />
                              )}
                              <span className="text-xs font-semibold text-[#C2410C] truncate">
                                {fruit
                                  ? activeCartoon.language === "sw"
                                    ? fruit.nameSw
                                    : fruit.nameEn
                                  : "Narrator"}
                              </span>
                            </div>

                            {line.audioDataUrl ? (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handlePlaySingleLine(line)}
                                  className="min-h-[30px] px-2.5 rounded-lg bg-[#FFEDD5] text-[#9A3412] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Play className="w-3 h-3" />
                                  <span>{playingLineId === line.id ? "Playing" : "Hear"}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isVoiceBusy || isRendering || rateLimitSecondsLeft > 0}
                                  onClick={() =>
                                    handleGenerateSingleVoice(scene.id, line, { forceRegenerate: true })
                                  }
                                  title="Re-voice only this line"
                                  aria-label="Re-voice only this line"
                                  className="min-w-[30px] min-h-[30px] rounded-lg hover:bg-[#E6E2DA] text-[#78716C] hover:text-[#18181B] inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                                >
                                  {isLineLoading ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <RotateCcw className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isVoiceBusy || isRendering || rateLimitSecondsLeft > 0}
                                onClick={() => handleGenerateSingleVoice(scene.id, line)}
                                className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                  lineErr
                                    ? "bg-amber-100 hover:bg-amber-200 text-amber-950 font-semibold"
                                    : "bg-[#F4F1EA] hover:bg-[#E6E2DA] text-[#18181B]"
                                }`}
                              >
                                {isLineLoading ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : lineErr ? (
                                  <RotateCcw className="w-3 h-3" />
                                ) : (
                                  <Mic className="w-3 h-3 text-[#C2410C]" />
                                )}
                                <span>
                                  {isLineLoading
                                    ? "Voicing"
                                    : rateLimitSecondsLeft > 0 && lineErr
                                      ? `${rateLimitSecondsLeft}s`
                                      : lineErr
                                        ? "Retry"
                                        : "Voice"}
                                </span>
                              </button>
                            )}
                          </div>

                          {lineErr && (
                            <p className="text-[11px] text-amber-900 leading-snug">
                              {lineErr.isRateLimit
                                ? "Rate limit (429) — wait for cooldown, then tap Retry."
                                : lineErr.message}
                            </p>
                          )}

                          <textarea
                            rows={2}
                            value={line.text}
                            onChange={(e) =>
                              updateLine(scene.id, line.id, {
                                text: e.target.value,
                                audioDataUrl: undefined,
                                audioDuration: undefined,
                                lipSyncEnvelope: undefined,
                              })
                            }
                            className="w-full p-2 rounded-lg border border-[#E6E2DA] bg-white text-xs text-[#18181B] leading-relaxed resize-none"
                          />

                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              aria-label="Character action"
                              value={line.action}
                              onChange={(e) =>
                                updateLine(scene.id, line.id, {
                                  action: e.target.value as CartoonAction,
                                })
                              }
                              className="min-h-[32px] px-2 rounded-lg border border-[#E6E2DA] bg-white text-[11px] text-[#3F3F46]"
                            >
                              {(Object.keys(ACTION_LABELS) as CartoonAction[]).map((a) => (
                                <option key={a} value={a}>
                                  Action: {ACTION_LABELS[a]}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label="Character expression"
                              value={line.emotion}
                              onChange={(e) =>
                                updateLine(scene.id, line.id, {
                                  emotion: e.target.value as CartoonEmotion,
                                })
                              }
                              className="min-h-[32px] px-2 rounded-lg border border-[#E6E2DA] bg-white text-[11px] text-[#3F3F46]"
                            >
                              {(Object.keys(EMOTION_LABELS) as CartoonEmotion[]).map((em) => (
                                <option key={em} value={em}>
                                  Mood: {EMOTION_LABELS[em]}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================= SAVED CARTOONS VIEW ================= */}
      {subView === "saved" && (
        <div className="space-y-4">
          {savedCartoons.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D6D3CB] bg-white/60 p-12 text-center space-y-3">
              <h2 className="font-display text-xl font-semibold text-[#18181B]">
                No saved cartoons yet
              </h2>
              <p className="text-sm text-[#57534E]">
                Create your first Talking Fruits cartoon and it will appear right here offline.
              </p>
              <button
                type="button"
                onClick={() => setSubView("create")}
                className="min-h-[44px] px-5 rounded-xl bg-[#C2410C] text-white text-sm font-semibold cursor-pointer"
              >
                Create a cartoon
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {savedCartoons.map((c) => {
                const leadFruit = FRUIT_MAP[c.cast[0] || "mango"];
                const vCount = c.videos?.length || 0;
                return (
                  <article
                    key={c.id}
                    className="rounded-2xl bg-white border border-[#E6E2DA] overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCartoon(c);
                        activeCartoonRef.current = c;
                        setLineErrors({});
                        setVoiceBanner(null);
                        setExportedVideo(c.videos?.[0] || null);
                        elapsedRef.current = 0;
                        setElapsedSec(0);
                        setSubView("stage");
                      }}
                      className="grid grid-cols-3 gap-0.5 bg-[#FEF3C7] aspect-[16/9] overflow-hidden cursor-pointer"
                    >
                      {c.cast.slice(0, 3).map((fid) => (
                        <img
                          key={fid}
                          src={FRUIT_MAP[fid].portraitUrl}
                          alt={FRUIT_MAP[fid].nameEn}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ))}
                      {c.cast.length === 2 && (
                        <img
                          src={leadFruit.portraitUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover opacity-55"
                        />
                      )}
                    </button>

                    <div className="p-4 flex-1 flex flex-col gap-3">
                      <div>
                        <p className="text-xs text-[#78716C] tabular-nums">
                          {c.language === "sw" ? "Kiswahili" : "English"} · {c.scenes.length} scenes
                          {vCount > 0 ? ` · ${vCount} video${vCount > 1 ? "s" : ""}` : ""}
                        </p>
                        <h3 className="font-display text-lg font-semibold text-[#18181B] mt-0.5 line-clamp-1">
                          {c.title}
                        </h3>
                        <p className="text-xs text-[#57534E] line-clamp-2 mt-1">{c.tagline}</p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-3 mt-auto border-t border-[#E6E2DA]">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveCartoon(c);
                            activeCartoonRef.current = c;
                            setLineErrors({});
                            setVoiceBanner(null);
                            setExportedVideo(c.videos?.[0] || null);
                            elapsedRef.current = 0;
                            setElapsedSec(0);
                            setSubView("stage");
                          }}
                          className="min-h-[38px] px-4 rounded-lg bg-[#18181B] text-white text-xs font-medium cursor-pointer"
                        >
                          Open Stage
                        </button>

                        {confirmDeleteId === c.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteCartoon(c.id);
                                if (activeCartoon?.id === c.id) setActiveCartoon(null);
                                setConfirmDeleteId(null);
                                await refreshSaved();
                                onNotify("info", "Cartoon removed.");
                              }}
                              className="min-h-[34px] px-2.5 rounded-lg bg-red-600 text-white text-xs font-medium cursor-pointer"
                            >
                              Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[34px] px-2 text-xs text-[#57534E] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(c.id)}
                            aria-label={`Delete ${c.title}`}
                            className="min-w-[38px] min-h-[38px] rounded-lg hover:bg-red-50 text-[#78716C] hover:text-red-700 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
