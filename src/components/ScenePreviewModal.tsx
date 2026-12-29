import { useRef, useState } from "react";
import { Download, Loader2, RefreshCw, Share2, Upload, X } from "lucide-react";
import {
  AtmosphereEffect,
  CAMERA_LABELS,
  CameraMove,
  EFFECT_LABELS,
  GENRES,
  StoryProject,
  StoryScene,
} from "../types/story";
import { SceneCanvasPreview } from "./SceneCanvasPreview";

interface ScenePreviewModalProps {
  story: StoryProject;
  scene: StoryScene;
  onClose: () => void;
  onUpdateScene: (sceneId: string, patch: Partial<StoryScene>) => void;
  onRefineWithAi: (scene: StoryScene, instruction: string) => Promise<void>;
  onDownloadPng: (scene: StoryScene) => Promise<void>;
  onSharePng: (scene: StoryScene) => Promise<void>;
}

const TINT_PRESETS = [
  { hex: "#0F172A", label: "Midnight" },
  { hex: "#7C2D12", label: "Ember" },
  { hex: "#134E4A", label: "Ocean" },
  { hex: "#3F3F46", label: "Slate" },
  { hex: "#78350F", label: "Golden" },
  { hex: "#4C1D95", label: "Dusk" },
];

export function ScenePreviewModal({
  story,
  scene,
  onClose,
  onUpdateScene,
  onRefineWithAi,
  onDownloadPng,
  onSharePng,
}: ScenePreviewModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [refineText, setRefineText] = useState("");
  const [isRefining, setIsRefining] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const handlePhotoUpload = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onUpdateScene(scene.id, { imageUrl: reader.result, isCustomImage: true });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRefine = async () => {
    if (!refineText.trim()) return;
    setIsRefining(true);
    try {
      await onRefineWithAi(scene, refineText.trim());
      setRefineText("");
    } finally {
      setIsRefining(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/55 backdrop-blur-xs p-0 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Customize Scene ${scene.number}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] bg-[#FBF9F5] rounded-t-3xl md:rounded-2xl overflow-hidden flex flex-col border border-[#E6E2DA] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle on mobile */}
        <div className="md:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-[#D6D3CB]" />
        </div>

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E6E2DA]">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#78716C]">
              Scene {scene.number} of {story.scenes.length}
            </p>
            <h3 className="font-display text-lg font-semibold text-[#18181B] truncate">
              {scene.heading}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scene editor"
            className="min-w-[44px] min-h-[44px] rounded-lg hover:bg-[#F4F1EA] flex items-center justify-center text-[#57534E] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-5 md:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Live scene visual preview */}
          <div className="lg:col-span-6 flex flex-col gap-3">
            <div className="aspect-[4/5] sm:aspect-[4/3] w-full rounded-xl overflow-hidden bg-[#18181B] border border-[#E6E2DA]">
              <SceneCanvasPreview
                story={story}
                scene={scene}
                width={800}
                height={600}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isExporting}
                onClick={async () => {
                  setIsExporting(true);
                  try {
                    await onDownloadPng(scene);
                  } finally {
                    setIsExporting(false);
                  }
                }}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={async () => {
                  setIsExporting(true);
                  try {
                    await onSharePng(scene);
                  } finally {
                    setIsExporting(false);
                  }
                }}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-[#D6D3CB] bg-white hover:bg-[#F4F1EA] text-[#18181B] text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Share2 className="w-4 h-4" />
                <span>Share Image</span>
              </button>
            </div>
          </div>

          {/* Controls */}
          <div className="lg:col-span-6 flex flex-col gap-5">
            {/* Backdrop picker */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm font-semibold text-[#18181B]">Scene artwork</label>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="text-xs font-medium text-[#C2410C] hover:text-[#9A3412] inline-flex items-center gap-1 cursor-pointer min-h-[32px]"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload photo</span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoUpload}
                />
              </div>
              <div className="grid grid-cols-5 gap-2">
                {GENRES.map((g) => {
                  const selected = !scene.isCustomImage && (scene.imageUrl || GENRES.find((x) => x.id === story.genre)?.backdropUrl) === g.backdropUrl;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() =>
                        onUpdateScene(scene.id, { imageUrl: g.backdropUrl, isCustomImage: false })
                      }
                      className={`group relative aspect-[4/3] rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                        selected ? "border-[#C2410C]" : "border-transparent hover:border-[#A8A29E]"
                      }`}
                      title={`Use ${g.label} artwork`}
                    >
                      <img
                        src={g.backdropUrl}
                        alt={g.label}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Motion & Atmosphere */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-semibold text-[#18181B] mb-1.5">
                  Camera motion
                </label>
                <select
                  value={scene.cameraMove}
                  onChange={(e) =>
                    onUpdateScene(scene.id, { cameraMove: e.target.value as CameraMove })
                  }
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6D3CB] bg-white text-sm text-[#18181B]"
                >
                  {(Object.keys(CAMERA_LABELS) as CameraMove[]).map((k) => (
                    <option key={k} value={k}>
                      {CAMERA_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#18181B] mb-1.5">
                  Atmosphere
                </label>
                <select
                  value={
                    scene.atmosphereEffect === "mist" || scene.atmosphereEffect === "sunbeams"
                      ? "none"
                      : scene.atmosphereEffect
                  }
                  onChange={(e) =>
                    onUpdateScene(scene.id, {
                      atmosphereEffect: e.target.value as AtmosphereEffect,
                    })
                  }
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6D3CB] bg-white text-sm text-[#18181B]"
                >
                  {(["none", "rain", "embers", "sparkle"] as AtmosphereEffect[]).map((k) => (
                    <option key={k} value={k}>
                      {EFFECT_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Mood tint */}
            <div>
              <label className="block text-sm font-semibold text-[#18181B] mb-2">
                Lighting mood tint
              </label>
              <div className="flex flex-wrap gap-2">
                {TINT_PRESETS.map((t) => {
                  const active = scene.tintHex.toLowerCase() === t.hex.toLowerCase();
                  return (
                    <button
                      key={t.hex}
                      type="button"
                      onClick={() => onUpdateScene(scene.id, { tintHex: t.hex })}
                      className={`min-h-[38px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors ${
                        active
                          ? "border-[#C2410C] bg-[#FFEDD5] text-[#9A3412]"
                          : "border-[#E6E2DA] bg-white text-[#57534E] hover:bg-[#F4F1EA]"
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-black/15"
                        style={{ backgroundColor: t.hex }}
                      />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Edit narration */}
            <div>
              <label className="block text-sm font-semibold text-[#18181B] mb-1.5">
                Scene narration ({story.language === "sw" ? "Kiswahili" : "English"})
              </label>
              <textarea
                rows={3}
                value={scene.narration}
                onChange={(e) => onUpdateScene(scene.id, { narration: e.target.value })}
                className="w-full p-3 rounded-lg border border-[#D6D3CB] bg-white text-sm text-[#18181B] leading-relaxed"
              />
            </div>

            {/* Refine with Gemini */}
            <div className="pt-3 border-t border-[#E6E2DA]">
              <label className="block text-sm font-semibold text-[#18181B] mb-1.5">
                Rewrite this scene with Gemini AI
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={refineText}
                  onChange={(e) => setRefineText(e.target.value)}
                  placeholder="e.g. Make it more suspenseful with thunder"
                  className="flex-1 min-h-[44px] px-3 rounded-lg border border-[#D6D3CB] bg-white text-sm text-[#18181B]"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleRefine();
                  }}
                />
                <button
                  type="button"
                  disabled={isRefining || !refineText.trim()}
                  onClick={handleRefine}
                  className="min-h-[44px] px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-sm font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isRefining ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  <span>Rewrite</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
