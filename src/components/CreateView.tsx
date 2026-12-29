import { useState } from "react";
import { ArrowRight, Loader2, Mic, Clapperboard, Languages, BookOpen } from "lucide-react";
import {
  GENRE_MAP,
  GENRES,
  GenreId,
  StoryLanguage,
  TONE_OPTIONS,
} from "../types/story";

import { FRUIT_CHARACTERS } from "../types/cartoon";

interface CreateViewProps {
  isGenerating: boolean;
  onGenerate: (params: {
    prompt: string;
    genre: GenreId;
    language: StoryLanguage;
    sceneCount: number;
    tone: string;
  }) => Promise<void>;
  hasActiveStory: boolean;
  onOpenStudio: () => void;
  onOpenCartoons: () => void;
}

export function CreateView({
  isGenerating,
  onGenerate,
  hasActiveStory,
  onOpenStudio,
  onOpenCartoons,
}: CreateViewProps) {
  const [language, setLanguage] = useState<StoryLanguage>("en");
  const [genre, setGenre] = useState<GenreId>("adventure");
  const [prompt, setPrompt] = useState("");
  const [sceneCount, setSceneCount] = useState(4);
  const [tone, setTone] = useState("cinematic");

  const selectedGenre = GENRE_MAP[genre];
  const starters = language === "sw" ? selectedGenre.startersSw : selectedGenre.startersEn;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onGenerate({ prompt: prompt.trim(), genre, language, sceneCount, tone });
  };

  return (
    <section className="max-w-7xl mx-auto px-4 md:px-8 pt-6 md:pt-10 pb-24 md:pb-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
        {/* Left: Story Builder Form */}
        <form onSubmit={handleSubmit} className="lg:col-span-7 flex flex-col gap-6">
          <div className="space-y-3">
            <p className="text-xs font-medium text-[#78716C] tracking-wide">
              English &amp; Kiswahili · Gemini AI Storytelling
            </p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-semibold tracking-tight leading-[1.12] text-[#18181B]">
              Write a story, hear it spoken, share it as video.
            </h1>
            <p className="text-[15px] md:text-base text-[#57534E] leading-relaxed max-w-2xl">
              Choose a language and genre below, add an idea (or leave blank for a surprise), and StoryMaker AI creates your full storyboard, voiceover script, and animated short video.
            </p>
          </div>

          {/* Step 1: Language */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-[#18181B]">1. Story language</label>
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F4F1EA] rounded-xl border border-[#E6E2DA] max-w-sm">
              <button
                type="button"
                onClick={() => setLanguage("en")}
                className={`min-h-[44px] px-4 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                  language === "en"
                    ? "bg-white text-[#18181B] shadow-xs"
                    : "text-[#57534E] hover:text-[#18181B]"
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLanguage("sw")}
                className={`min-h-[44px] px-4 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                  language === "sw"
                    ? "bg-white text-[#18181B] shadow-xs"
                    : "text-[#57534E] hover:text-[#18181B]"
                }`}
              >
                Kiswahili
              </button>
            </div>
          </div>

          {/* Step 2: Genre */}
          <div className="space-y-2.5">
            <label className="block text-sm font-semibold text-[#18181B]">
              2. Choose a genre
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {GENRES.map((g) => {
                const active = genre === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGenre(g.id)}
                    className={`group relative rounded-xl overflow-hidden text-left border-2 transition-all cursor-pointer focus-visible:ring-2 ${
                      active
                        ? "border-[#C2410C] shadow-sm"
                        : "border-transparent hover:border-[#D6D3CB]"
                    }`}
                  >
                    <div
                      className="aspect-[4/3] w-full relative overflow-hidden"
                      style={{ background: g.fallbackGradient }}
                    >
                      <img
                        src={g.backdropUrl}
                        alt={`${g.label} genre artwork`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                      <div className="absolute bottom-2 left-2.5 right-2">
                        <p className="text-sm font-semibold text-white leading-tight truncate">
                          {language === "sw" ? g.swLabel : g.label}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Idea prompt */}
          <div className="space-y-2">
            <label htmlFor="story-prompt" className="block text-sm font-semibold text-[#18181B]">
              3. What should happen in your story?
            </label>
            <textarea
              id="story-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                language === "sw"
                  ? "Andika wazo lako la hadithi hapa, au acha wazi ili Gemini ikubunie hadithi mpya..."
                  : "Type your story idea here, or leave blank and let Gemini surprise you..."
              }
              className="w-full p-3.5 rounded-xl border border-[#D6D3CB] bg-white text-[15px] text-[#18181B] placeholder:text-[#A8A29E] leading-relaxed resize-none"
            />
            <div className="space-y-1.5 pt-0.5">
              <p className="text-xs font-medium text-[#78716C]">
                {language === "sw" ? "Jaribu wazo hili:" : "Quick starter ideas:"}
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                {starters.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setPrompt(s)}
                    className="flex-1 text-left px-3 py-2 rounded-lg border border-[#E6E2DA] bg-[#F4F1EA]/70 hover:bg-[#F4F1EA] text-xs text-[#57534E] hover:text-[#18181B] transition-colors leading-snug cursor-pointer"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Step 4: Length & Tone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="story-length" className="block text-sm font-semibold text-[#18181B]">
                Scenes &amp; length
              </label>
              <select
                id="story-length"
                value={sceneCount}
                onChange={(e) => setSceneCount(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D3CB] bg-white text-sm text-[#18181B]"
              >
                <option value={3}>3 scenes · Quick reel (~24s)</option>
                <option value={4}>4 scenes · Standard story (~35s)</option>
                <option value={5}>5 scenes · Rich short (~45s)</option>
                <option value={6}>6 scenes · Extended tale (~55s)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="story-tone" className="block text-sm font-semibold text-[#18181B]">
                Storytelling mood
              </label>
              <select
                id="story-tone"
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D3CB] bg-white text-sm text-[#18181B]"
              >
                {TONE_OPTIONS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Primary Action */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={isGenerating}
              className="min-h-[50px] px-7 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] active:scale-[0.99] text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 transition-all shadow-sm cursor-pointer disabled:opacity-70 disabled:cursor-wait"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>
                    {language === "sw" ? "Inatunga hadithi..." : "Writing your story..."}
                  </span>
                </>
              ) : (
                <>
                  <span>{language === "sw" ? "Tengeneza Hadithi" : "Generate Story"}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {hasActiveStory && !isGenerating && (
              <button
                type="button"
                onClick={onOpenStudio}
                className="min-h-[50px] px-5 rounded-xl border border-[#D6D3CB] bg-white hover:bg-[#F4F1EA] text-[#18181B] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>Open current story</span>
              </button>
            )}
          </div>

          {/* Shortcut to Talking Fruits Cartoon Studio */}
          <button
            type="button"
            onClick={onOpenCartoons}
            className="w-full p-3.5 sm:p-4 rounded-2xl bg-white border border-[#E6E2DA] hover:border-[#C2410C]/50 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex -space-x-2.5 shrink-0">
                {FRUIT_CHARACTERS.slice(0, 3).map((f) => (
                  <img
                    key={f.id}
                    src={f.portraitUrl}
                    alt={f.nameEn}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border-2 border-white shadow-xs"
                  />
                ))}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#18181B] leading-snug truncate">
                  Talking Fruits Cartoon Studio
                </p>
                <p className="text-xs text-[#78716C] truncate">
                  Animate talking, dancing &amp; laughing 3D fruits in English or Swahili
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#C2410C] shrink-0 transition-transform group-hover:translate-x-0.5" />
          </button>
        </form>

        {/* Right: Featured Genre Showcase & Clear 3-Step Guide */}
        <aside className="lg:col-span-5 flex flex-col justify-between rounded-2xl overflow-hidden bg-white border border-[#E6E2DA]">
          <div
            className="relative aspect-[4/3] lg:aspect-auto lg:flex-1 min-h-[240px] overflow-hidden"
            style={{ background: selectedGenre.fallbackGradient }}
          >
            <img
              src={selectedGenre.backdropUrl}
              alt={`${selectedGenre.label} scene backdrop preview`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/82 via-black/25 to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 text-white">
              <p className="text-xs font-medium text-white/80 mb-1">
                {language === "sw" ? selectedGenre.swLabel : selectedGenre.label} ·{" "}
                {language === "sw" ? "Kiswahili" : "English"}
              </p>
              <h2 className="font-display text-2xl font-semibold leading-snug">
                {selectedGenre.label} Story Studio
              </h2>
              <p className="text-sm text-white/85 mt-1 leading-relaxed">
                {selectedGenre.description}
              </p>
            </div>
          </div>

          <div className="p-5 md:p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[#18181B]">How StoryMaker AI works</h3>
            <ul className="space-y-3 text-sm text-[#57534E]">
              <li className="flex items-start gap-3">
                <BookOpen className="w-4 h-4 text-[#C2410C] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#18181B] font-medium">Bilingual scripts:</strong> Gemini writes vivid scenes in English or Swahili with one-tap translation.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <Mic className="w-4 h-4 text-[#C2410C] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#18181B] font-medium">Natural voiceover:</strong> Generate expressive WAV narration per scene and download or sync to video.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <Clapperboard className="w-4 h-4 text-[#C2410C] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#18181B] font-medium">Scene visuals &amp; video:</strong> Customize each scene with cinematic artwork, your own Android photos, motion effects, and burned-in subtitles, then export a shareable video.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <Languages className="w-4 h-4 text-[#C2410C] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#18181B] font-medium">Built for sharing:</strong> Save stories offline on your phone and share PNG images, audio, and videos straight to WhatsApp, TikTok, or Reels.
                </span>
              </li>
            </ul>
            <p className="text-xs text-[#78716C] pt-2 border-t border-[#E6E2DA] leading-relaxed">
              Note: Story writing and voice narration run on Gemini AI. Custom AI image generation and cloud video models require a paid API key, so this studio uses built-in cinematic artwork, photo upload, and in-browser video rendering.
            </p>
          </div>
        </aside>
      </div>
    </section>
  );
}
