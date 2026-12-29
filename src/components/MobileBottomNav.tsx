import { Bookmark, Clapperboard, Layers, PenLine, Smile } from "lucide-react";
import { AppTab } from "../types/story";

interface MobileBottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  hasActiveStory: boolean;
  savedCount: number;
}

export function MobileBottomNav({
  activeTab,
  onSelectTab,
  hasActiveStory,
  savedCount,
}: MobileBottomNavProps) {
  const items: { id: AppTab; label: string; icon: typeof PenLine; disabled?: boolean }[] = [
    { id: "create", label: "Create", icon: PenLine },
    { id: "studio", label: "Scenes", icon: Layers, disabled: !hasActiveStory },
    { id: "video", label: "Video", icon: Clapperboard, disabled: !hasActiveStory },
    { id: "cartoons", label: "Cartoons", icon: Smile },
    { id: "library", label: savedCount > 0 ? `Saved (${savedCount})` : "Saved", icon: Bookmark },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FBF9F5]/95 backdrop-blur-md border-t border-[#E6E2DA] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-[60px] items-center">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={item.disabled}
              onClick={() => onSelectTab(item.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                active ? "text-[#C2410C]" : "text-[#57534E]"
              }`}
            >
              <Icon className="w-[20px] h-[20px]" strokeWidth={active ? 2.3 : 1.8} />
              <span className="text-[10px] font-medium leading-none tracking-tight whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
