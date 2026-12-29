import { useMemo, useState } from "react";
import { Clapperboard, Search, Trash2, BookOpen } from "lucide-react";
import { GENRE_MAP, GENRES, GenreId, StoryProject } from "../types/story";

interface LibraryViewProps {
  projects: StoryProject[];
  onOpenProject: (project: StoryProject) => void;
  onOpenVideo: (project: StoryProject) => void;
  onDeleteProject: (id: string) => Promise<void>;
  onStartCreate: () => void;
}

export function LibraryView({
  projects,
  onOpenProject,
  onOpenVideo,
  onDeleteProject,
  onStartCreate,
}: LibraryViewProps) {
  const [query, setQuery] = useState("");
  const [genreFilter, setGenreFilter] = useState<GenreId | "all">("all");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (genreFilter !== "all" && p.genre !== genreFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.logline.toLowerCase().includes(q) ||
        p.setting.toLowerCase().includes(q)
      );
    });
  }, [projects, query, genreFilter]);

  return (
    <section className="max-w-7xl mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-28 md:pb-16 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#E6E2DA]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#18181B]">
            Saved stories
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Stored offline on this device—including scene photos, voiceovers, and exported videos.
          </p>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search stories..."
            className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-[#D6D3CB] bg-white text-sm text-[#18181B]"
          />
        </div>
      </div>

      {/* Genre filter buttons */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setGenreFilter("all")}
          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            genreFilter === "all"
              ? "bg-[#18181B] text-white"
              : "bg-[#F4F1EA] text-[#57534E] hover:text-[#18181B]"
          }`}
        >
          All ({projects.length})
        </button>
        {GENRES.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setGenreFilter(g.id)}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              genreFilter === g.id
                ? "bg-[#18181B] text-white"
                : "bg-[#F4F1EA] text-[#57534E] hover:text-[#18181B]"
            }`}
          >
            {g.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D6D3CB] bg-white/60 p-10 md:p-14 text-center space-y-4">
          <BookOpen className="w-8 h-8 text-[#A8A29E] mx-auto" />
          <div className="space-y-1">
            <h2 className="font-display text-xl font-semibold text-[#18181B]">
              {projects.length === 0 ? "No saved stories yet" : "No stories match that filter"}
            </h2>
            <p className="text-sm text-[#57534E] max-w-md mx-auto">
              {projects.length === 0
                ? "Create your first English or Swahili story and tap Save to keep it here for offline reading and sharing."
                : "Try clearing your search or picking a different genre."}
            </p>
          </div>
          {projects.length === 0 && (
            <button
              type="button"
              onClick={onStartCreate}
              className="min-h-[44px] px-6 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-sm font-semibold cursor-pointer"
            >
              Create your first story
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((p) => {
            const g = GENRE_MAP[p.genre];
            const thumb = p.scenes[0]?.imageUrl || g.backdropUrl;
            const voicesReady = p.scenes.filter((s) => Boolean(s.audioDataUrl)).length;
            const videoCount = p.videos?.length || 0;
            const dateStr = new Date(p.updatedAt || p.createdAt).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            });

            return (
              <article
                key={p.id}
                className="rounded-2xl bg-white border border-[#E6E2DA] overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => onOpenProject(p)}
                  className="aspect-[16/10] w-full overflow-hidden relative block text-left cursor-pointer"
                  style={{ background: g.fallbackGradient }}
                >
                  <img
                    src={thumb}
                    alt={p.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-300"
                  />
                </button>

                <div className="p-4 flex-1 flex flex-col gap-3">
                  <div>
                    <p className="text-xs text-[#78716C] tabular-nums">
                      {g.label} · {p.language === "sw" ? "Kiswahili" : "English"} · {dateStr}
                    </p>
                    <h2 className="font-display text-lg font-semibold text-[#18181B] mt-0.5 line-clamp-2">
                      {p.title}
                    </h2>
                    <p className="text-sm text-[#57534E] line-clamp-2 mt-1 leading-relaxed">
                      {p.logline}
                    </p>
                  </div>

                  <p className="text-xs text-[#78716C] tabular-nums mt-auto">
                    {p.scenes.length} scenes
                    {voicesReady > 0 ? ` · ${voicesReady} voices` : ""}
                    {videoCount > 0 ? ` · ${videoCount} video${videoCount > 1 ? "s" : ""}` : ""}
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#E6E2DA]">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenProject(p)}
                        className="min-h-[40px] px-3.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium cursor-pointer"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenVideo(p)}
                        className="min-h-[40px] px-3 rounded-lg border border-[#E6E2DA] hover:bg-[#F4F1EA] text-[#18181B] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Clapperboard className="w-3.5 h-3.5" />
                        <span>Video</span>
                      </button>
                    </div>

                    {confirmDeleteId === p.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteProject(p.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[36px] px-2.5 rounded-lg bg-red-600 text-white text-xs font-medium cursor-pointer"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] px-2 rounded-lg text-xs text-[#57534E] hover:bg-[#F4F1EA] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(p.id)}
                        aria-label={`Delete ${p.title}`}
                        className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-red-50 text-[#78716C] hover:text-red-700 flex items-center justify-center cursor-pointer"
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
    </section>
  );
}
