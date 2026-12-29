import { Plus } from "lucide-react";
import { AppTab } from "../types/story";

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onNewStory: () => void;
  hasActiveStory: boolean;
  savedCount: number;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: "create", label: "Create" },
  { id: "studio", label: "Scenes" },
  { id: "video", label: "Video" },
  { id: "cartoons", label: "Cartoons" },
  { id: "library", label: "Saved" },
];

export function TopBar({
  activeTab,
  onSelectTab,
  onNewStory,
  hasActiveStory,
  savedCount,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-14 md:h-16 bg-[#FBF9F5]/92 backdrop-blur-md border-b border-[#E6E2DA]">
      <div className="max-w-7xl mx-auto h-full px-4 md:px-8 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab("create")}
          className="font-display text-lg md:text-xl font-semibold tracking-tight text-[#18181B] whitespace-nowrap shrink-0 cursor-pointer"
        >
          StoryMaker AI
        </button>

        {/* Zone 2: Desktop single-line navigation links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const disabled = (item.id === "studio" || item.id === "video") && !hasActiveStory;
            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isActive
                    ? "text-[#18181B]"
                    : "text-[#57534E] hover:text-[#18181B]"
                }`}
              >
                {item.id === "library" && savedCount > 0 ? `Saved (${savedCount})` : item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-[1px] h-[2px] bg-[#C2410C]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onNewStory}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] active:scale-[0.98] text-white text-sm font-medium inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>New Story</span>
          </button>
        </div>
      </div>
    </header>
  );
}
