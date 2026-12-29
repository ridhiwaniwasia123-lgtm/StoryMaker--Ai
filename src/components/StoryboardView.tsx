import { useRef, useState } from "react";
import {
  Bookmark,
  Clapperboard,
  Download,
  ImagePlus,
  Languages,
  Loader2,
  Mic,
  Pause,
  Play,
  Share2,
  SlidersHorizontal,
  Volume2,
} from "lucide-react";
import {
  CAMERA_LABELS,
  EFFECT_LABELS,
  GENRE_MAP,
  NARRATION_STYLES,
  StoryProject,
  StoryScene,
  VOICE_OPTIONS,
  VoiceId,
} from "../types/story";
import { SceneCanvasPreview } from "./SceneCanvasPreview";
import { ScenePreviewModal } from "./ScenePreviewModal";
import { formatTimecode } from "../lib/share";

interface StoryboardViewProps {
  story: StoryProject;
  isTranslating: boolean;
  isSaving: boolean;
  generatingVoiceId: string | null;
  isGeneratingAllVoices: boolean;
  onUpdateStory: (patch: Partial<StoryProject>) => void;
  onUpdateScene: (sceneId: string, patch: Partial<StoryScene>) => void;
  onTranslateStory: () => Promise<void>;
  onSaveStory: () => Promise<void>;
  onShareText: () => Promise<void>;
  onGenerateVoiceForScene: (scene: StoryScene, voice: VoiceId, styleCue: string) => Promise<void>;
  onGenerateAllVoices: (voice: VoiceId, styleCue: string) => Promise<void>;
  onRefineScene: (scene: StoryScene, instruction: string) => Promise<void>;
  onDownloadScenePng: (scene: StoryScene) => Promise<void>;
  onShareScenePng: (scene: StoryScene) => Promise<void>;
  onDownloadSceneAudio: (scene: StoryScene) => Promise<void>;
  onOpenVideoStudio: () => void;
}

export function StoryboardView({
  story,
  isTranslating,
  isSaving,
  generatingVoiceId,
  isGeneratingAllVoices,
  onUpdateStory,
  onUpdateScene,
  onTranslateStory,
  onSaveStory,
  onShareText,
  onGenerateVoiceForScene,
  onGenerateAllVoices,
  onRefineScene,
  onDownloadScenePng,
  onShareScenePng,
  onDownloadSceneAudio,
  onOpenVideoStudio,
}: StoryboardViewProps) {
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null);
  const [playingSceneId, setPlayingSceneId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadTargetSceneId, setUploadTargetSceneId] = useState<string | null>(null);

  const genreMeta = GENRE_MAP[story.genre];
  const selectedStyle =
    NARRATION_STYLES.find((s) => s.id === story.preferredStyle) || NARRATION_STYLES[0];
  const narratedCount = story.scenes.filter((s) => Boolean(s.audioDataUrl)).length;
  const editingScene = story.scenes.find((s) => s.id === editingSceneId) || null;

  const togglePlayAudio = (scene: StoryScene) => {
    if (!scene.audioDataUrl) return;
    if (playingSceneId === scene.id && audioRef.current) {
      audioRef.current.pause();
      setPlayingSceneId(null);
      return;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(scene.audioDataUrl);
    audioRef.current = audio;
    setPlayingSceneId(scene.id);
    audio.onended = () => setPlayingSceneId(null);
    audio.onerror = () => setPlayingSceneId(null);
    audio.play().catch(() => setPlayingSceneId(null));
  };

  const handleQuickUpload = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file || !uploadTargetSceneId) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onUpdateScene(uploadTargetSceneId, { imageUrl: reader.result, isCustomImage: true });
      }
      setUploadTargetSceneId(null);
    };
    reader.readAsDataURL(file);
    ev.target.value = "";
  };

  return (
    <section className="max-w-7xl mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-28 md:pb-16 space-y-6">
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleQuickUpload}
      />

      {/* Story Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-[#E6E2DA]">
        <div className="space-y-2 max-w-3xl">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#78716C]">
            <span>{story.language === "sw" ? genreMeta.swLabel : genreMeta.label}</span>
            <span aria-hidden="true">·</span>
            <span>{story.language === "sw" ? "Kiswahili" : "English"}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{story.scenes.length} scenes</span>
            {story.setting && (
              <>
                <span aria-hidden="true">·</span>
                <span>{story.setting}</span>
              </>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold tracking-tight text-[#18181B]">
            {story.title}
          </h1>
          <p className="text-[15px] text-[#57534E] leading-relaxed">{story.logline}</p>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isTranslating}
            onClick={onTranslateStory}
            className="min-h-[44px] px-3.5 rounded-lg border border-[#D6D3CB] bg-white hover:bg-[#F4F1EA] text-sm font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {isTranslating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Languages className="w-4 h-4 text-[#C2410C]" />
            )}
            <span>{story.language === "sw" ? "Translate to English" : "Tafsiri Kiswahili"}</span>
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={onSaveStory}
            className="min-h-[44px] px-3.5 rounded-lg border border-[#D6D3CB] bg-white hover:bg-[#F4F1EA] text-sm font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Bookmark className="w-4 h-4" />
            <span>{isSaving ? "Saving..." : "Save"}</span>
          </button>

          <button
            type="button"
            onClick={onShareText}
            className="min-h-[44px] px-3.5 rounded-lg border border-[#D6D3CB] bg-white hover:bg-[#F4F1EA] text-sm font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span>Share</span>
          </button>

          <button
            type="button"
            onClick={onOpenVideoStudio}
            className="min-h-[44px] px-5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Clapperboard className="w-4 h-4" />
            <span>Make Video</span>
          </button>
        </div>
      </div>

      {/* Voice Narration Control Strip */}
      <div className="p-4 md:p-5 rounded-2xl bg-white border border-[#E6E2DA] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="flex items-center gap-2 shrink-0">
            <Volume2 className="w-4 h-4 text-[#C2410C]" />
            <span className="text-sm font-semibold text-[#18181B]">Voice narration</span>
            <span className="text-xs text-[#78716C] tabular-nums">
              {narratedCount}/{story.scenes.length} ready
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1 max-w-lg">
            <select
              aria-label="Narrator voice"
              value={story.preferredVoice}
              onChange={(e) => onUpdateStory({ preferredVoice: e.target.value as VoiceId })}
              className="min-h-[42px] px-3 rounded-lg border border-[#D6D3CB] bg-[#FBF9F5] text-sm text-[#18181B]"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} — {v.character}
                </option>
              ))}
            </select>
            <select
              aria-label="Narration style"
              value={story.preferredStyle}
              onChange={(e) => onUpdateStory({ preferredStyle: e.target.value })}
              className="min-h-[42px] px-3 rounded-lg border border-[#D6D3CB] bg-[#FBF9F5] text-sm text-[#18181B]"
            >
              {NARRATION_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          disabled={isGeneratingAllVoices || generatingVoiceId !== null}
          onClick={() => onGenerateAllVoices(story.preferredVoice, selectedStyle.cue)}
          className="min-h-[44px] px-5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-sm font-medium inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-60"
        >
          {isGeneratingAllVoices ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Generating voices...</span>
            </>
          ) : (
            <>
              <Mic className="w-4 h-4" />
              <span>
                {narratedCount === story.scenes.length
                  ? "Regenerate all voices"
                  : "Narrate all scenes"}
              </span>
            </>
          )}
        </button>
      </div>

      {/* Scene Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6">
        {story.scenes.map((scene) => {
          const isVoiceLoading = generatingVoiceId === scene.id;
          const isPlaying = playingSceneId === scene.id;

          return (
            <article
              key={scene.id}
              className="rounded-2xl bg-white border border-[#E6E2DA] overflow-hidden flex flex-col"
            >
              {/* Rendered Canvas Scene Visual */}
              <div className="relative aspect-[4/3] bg-[#18181B] overflow-hidden">
                <SceneCanvasPreview
                  story={story}
                  scene={scene}
                  width={640}
                  height={480}
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-3 right-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setUploadTargetSceneId(scene.id);
                      uploadInputRef.current?.click();
                    }}
                    title="Upload your own photo for this scene"
                    className="min-h-[36px] px-2.5 rounded-lg bg-black/65 hover:bg-black/80 text-white text-xs font-medium inline-flex items-center gap-1 backdrop-blur-xs cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSceneId(scene.id)}
                    className="min-h-[36px] px-2.5 rounded-lg bg-black/65 hover:bg-black/80 text-white text-xs font-medium inline-flex items-center gap-1 backdrop-blur-xs cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                </div>
              </div>

              {/* Scene Body */}
              <div className="p-4 sm:p-5 flex-1 flex flex-col gap-3">
                <div>
                  <p className="text-xs font-medium text-[#78716C] tabular-nums">
                    {story.language === "sw" ? "Sehemu" : "Scene"} {scene.number} ·{" "}
                    {CAMERA_LABELS[scene.cameraMove]} · {EFFECT_LABELS[scene.atmosphereEffect]}
                  </p>
                  <h2 className="font-display text-lg font-semibold text-[#18181B] mt-0.5">
                    {scene.heading}
                  </h2>
                </div>

                <p className="text-sm text-[#3F3F46] leading-relaxed flex-1">
                  {scene.narration}
                </p>

                <p className="text-xs text-[#78716C] leading-snug pt-2 border-t border-[#F4F1EA]">
                  <strong className="font-medium text-[#57534E]">Scene direction:</strong>{" "}
                  {scene.visualPrompt}
                </p>

                {/* Controls Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E6E2DA]">
                  <div className="flex items-center gap-1.5">
                    {scene.audioDataUrl ? (
                      <>
                        <button
                          type="button"
                          onClick={() => togglePlayAudio(scene)}
                          className="min-h-[40px] px-3 rounded-lg bg-[#FFEDD5] hover:bg-[#FED7AA] text-[#9A3412] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {isPlaying ? (
                            <Pause className="w-3.5 h-3.5" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                          <span className="tabular-nums">
                            {isPlaying
                              ? "Playing"
                              : `Play ${formatTimecode(scene.audioDuration || scene.durationSeconds)}`}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDownloadSceneAudio(scene)}
                          aria-label={`Download scene ${scene.number} voiceover audio`}
                          title="Download voiceover WAV"
                          className="min-w-[40px] min-h-[40px] rounded-lg border border-[#E6E2DA] bg-[#FBF9F5] hover:bg-[#F4F1EA] text-[#57534E] flex items-center justify-center cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isVoiceLoading || isGeneratingAllVoices}
                        onClick={() =>
                          onGenerateVoiceForScene(scene, story.preferredVoice, selectedStyle.cue)
                        }
                        className="min-h-[40px] px-3 rounded-lg bg-[#F4F1EA] hover:bg-[#E6E2DA] text-[#18181B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {isVoiceLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Mic className="w-3.5 h-3.5 text-[#C2410C]" />
                        )}
                        <span>{isVoiceLoading ? "Recording..." : "Add Voice"}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onDownloadScenePng(scene)}
                      className="min-h-[40px] px-2.5 rounded-lg border border-[#E6E2DA] bg-white hover:bg-[#F4F1EA] text-[#18181B] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Image</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onShareScenePng(scene)}
                      aria-label={`Share scene ${scene.number} image`}
                      className="min-w-[40px] min-h-[40px] rounded-lg border border-[#E6E2DA] bg-white hover:bg-[#F4F1EA] text-[#18181B] flex items-center justify-center cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Share Caption & Cast Strip */}
      {(story.shareCaption || story.characters.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4">
          {story.characters.length > 0 && (
            <div className="lg:col-span-5 p-5 rounded-2xl bg-white border border-[#E6E2DA] space-y-3">
              <h3 className="text-sm font-semibold text-[#18181B]">Characters</h3>
              <ul className="divide-y divide-[#F4F1EA]">
                {story.characters.map((c, idx) => (
                  <li key={`${c.name}-${idx}`} className="py-2 flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium text-[#18181B]">{c.name}</span>
                    <span className="text-xs text-[#78716C] text-right">{c.role}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {story.shareCaption && (
            <div className="lg:col-span-7 p-5 rounded-2xl bg-white border border-[#E6E2DA] space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-[#18181B]">Ready-to-post caption</h3>
                <button
                  type="button"
                  onClick={onShareText}
                  className="text-xs font-medium text-[#C2410C] hover:text-[#9A3412] cursor-pointer"
                >
                  Copy / Share
                </button>
              </div>
              <p className="text-sm text-[#3F3F46] leading-relaxed">{story.shareCaption}</p>
              {story.hashtags.length > 0 && (
                <p className="text-xs text-[#78716C]">
                  {story.hashtags.map((h) => `#${h}`).join(" ")}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Scene Editor Bottom Sheet / Modal */}
      {editingScene && (
        <ScenePreviewModal
          story={story}
          scene={editingScene}
          onClose={() => setEditingSceneId(null)}
          onUpdateScene={onUpdateScene}
          onRefineWithAi={onRefineScene}
          onDownloadPng={onDownloadScenePng}
          onSharePng={onShareScenePng}
        />
      )}
    </section>
  );
}
