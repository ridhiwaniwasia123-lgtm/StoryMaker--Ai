import { useCallback, useEffect, useRef, useState } from "react";
import {
  AppTab,
  GENRE_MAP,
  GenreId,
  SavedVideo,
  StoryLanguage,
  StoryProject,
  StoryScene,
  VoiceId,
} from "./types/story";
import { deleteProject, listProjects, saveProject } from "./lib/storage";
import { renderSceneToPngBlob } from "./lib/sceneCanvas";
import {
  dataUrlToBlob,
  getAudioDurationFromDataUrl,
  safeFileName,
  shareFileOrDownload,
  shareStoryText,
  triggerDownload,
} from "./lib/share";
import { TopBar } from "./components/TopBar";
import { MobileBottomNav } from "./components/MobileBottomNav";
import { CreateView } from "./components/CreateView";
import { StoryboardView } from "./components/StoryboardView";
import { VideoStudioView } from "./components/VideoStudioView";
import { LibraryView } from "./components/LibraryView";
import { TalkingFruitsStudio } from "./components/TalkingFruitsStudio";
import { Toast, ToastMessage } from "./components/Toast";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("create");
  const [currentStory, setCurrentStory] = useState<StoryProject | null>(null);
  const [savedProjects, setSavedProjects] = useState<StoryProject[]>([]);

  const [isGenerating, setIsGenerating] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [generatingVoiceId, setGeneratingVoiceId] = useState<string | null>(null);
  const [isGeneratingAllVoices, setIsGeneratingAllVoices] = useState(false);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((type: ToastMessage["type"], text: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), type, text });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const refreshLibrary = useCallback(async () => {
    const items = await listProjects();
    setSavedProjects(items);
    return items;
  }, []);

  useEffect(() => {
    refreshLibrary();
  }, [refreshLibrary]);

  const handleGenerateStory = async (params: {
    prompt: string;
    genre: GenreId;
    language: StoryLanguage;
    sceneCount: number;
    tone: string;
  }) => {
    setIsGenerating(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/stories/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Could not generate story. Please try again.");
      }

      const genreBackdrop = GENRE_MAP[params.genre].backdropUrl;
      const now = Date.now();
      const project: StoryProject = {
        id: `story-${now}`,
        createdAt: now,
        updatedAt: now,
        title: data.title,
        logline: data.logline,
        setting: data.setting,
        mood: data.mood,
        genre: params.genre,
        language: params.language,
        tone: params.tone,
        audience: data.audience || "general",
        promptUsed: params.prompt,
        characters: data.characters || [],
        shareCaption: data.shareCaption || "",
        hashtags: data.hashtags || [],
        scenes: (data.scenes || []).map((s: StoryScene) => ({
          ...s,
          imageUrl: genreBackdrop,
          isCustomImage: false,
        })),
        preferredVoice: params.genre === "horror" || params.genre === "mystery" ? "Charon" : params.genre === "comedy" ? "Puck" : "Kore",
        preferredStyle:
          params.genre === "horror"
            ? "dramatic"
            : params.genre === "romance"
            ? "heartfelt"
            : params.genre === "comedy"
            ? "playful"
            : "cinematic",
        videos: [],
      };

      setCurrentStory(project);
      await saveProject(project);
      await refreshLibrary();
      setActiveTab("studio");
      window.scrollTo({ top: 0, behavior: "smooth" });
      notify("success", "Story created and saved to your library!");
    } catch (err) {
      notify("error", (err as Error)?.message || "Could not generate story.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleUpdateStory = useCallback((patch: Partial<StoryProject>) => {
    setCurrentStory((prev) => (prev ? { ...prev, ...patch, updatedAt: Date.now() } : prev));
  }, []);

  const handleUpdateScene = useCallback((sceneId: string, patch: Partial<StoryScene>) => {
    setCurrentStory((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        updatedAt: Date.now(),
        scenes: prev.scenes.map((s) => (s.id === sceneId ? { ...s, ...patch } : s)),
      };
    });
  }, []);

  const handleSaveStory = async () => {
    if (!currentStory) return;
    setIsSaving(true);
    try {
      await saveProject(currentStory);
      await refreshLibrary();
      notify("success", "Story saved offline on this device.");
    } catch (err) {
      notify("error", (err as Error)?.message || "Could not save story.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleTranslateStory = async () => {
    if (!currentStory) return;
    const targetLanguage: StoryLanguage = currentStory.language === "sw" ? "en" : "sw";
    setIsTranslating(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/stories/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetLanguage, story: currentStory }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Translation failed.");

      const t = data.translated;
      const updated: StoryProject = {
        ...currentStory,
        language: targetLanguage,
        title: t.title || currentStory.title,
        logline: t.logline || currentStory.logline,
        setting: t.setting || currentStory.setting,
        mood: t.mood || currentStory.mood,
        shareCaption: t.shareCaption || currentStory.shareCaption,
        characters: Array.isArray(t.characters) ? t.characters : currentStory.characters,
        scenes: currentStory.scenes.map((s, idx) => {
          const ts = t.scenes?.[idx];
          return {
            ...s,
            heading: ts?.heading || s.heading,
            narration: ts?.narration || s.narration,
            // Clear old-language audio so user generates matching voice
            audioDataUrl: undefined,
            audioDuration: undefined,
          };
        }),
        updatedAt: Date.now(),
      };
      setCurrentStory(updated);
      await saveProject(updated);
      await refreshLibrary();
      notify(
        "success",
        targetLanguage === "sw"
          ? "Story translated to Kiswahili!"
          : "Story translated to English!"
      );
    } catch (err) {
      notify("error", (err as Error)?.message || "Could not translate story.");
    } finally {
      setIsTranslating(false);
    }
  };

  const generateVoiceInternal = async (
    story: StoryProject,
    scene: StoryScene,
    voice: VoiceId,
    styleCue: string
  ): Promise<{ audioDataUrl: string; audioDuration: number }> => {
    const res = await fetch(`${API_BASE_URL}/api/audio/narrate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: scene.narration,
        language: story.language,
        voice,
        style: styleCue,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || "Voice narration failed.");

    const audioDataUrl = `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`;
    const audioDuration = await getAudioDurationFromDataUrl(audioDataUrl);
    return { audioDataUrl, audioDuration };
  };

  const handleGenerateVoiceForScene = async (
    scene: StoryScene,
    voice: VoiceId,
    styleCue: string
  ) => {
    if (!currentStory) return;
    setGeneratingVoiceId(scene.id);
    try {
      const { audioDataUrl, audioDuration } = await generateVoiceInternal(
        currentStory,
        scene,
        voice,
        styleCue
      );
      setCurrentStory((prev) => {
        if (!prev) return prev;
        const next: StoryProject = {
          ...prev,
          updatedAt: Date.now(),
          scenes: prev.scenes.map((s) =>
            s.id === scene.id
              ? { ...s, audioDataUrl, audioDuration, audioVoice: voice }
              : s
          ),
        };
        saveProject(next).catch(() => {});
        return next;
      });
      notify("success", `Voice narration ready for Scene ${scene.number}.`);
    } catch (err) {
      notify("error", (err as Error)?.message || "Could not generate voice narration.");
    } finally {
      setGeneratingVoiceId(null);
    }
  };

  const handleGenerateAllVoices = async (voice: VoiceId, styleCue: string) => {
    if (!currentStory) return;
    setIsGeneratingAllVoices(true);
    let workingStory: StoryProject = { ...currentStory };
    let successCount = 0;

    try {
      for (const scene of workingStory.scenes) {
        setGeneratingVoiceId(scene.id);
        const { audioDataUrl, audioDuration } = await generateVoiceInternal(
          workingStory,
          scene,
          voice,
          styleCue
        );
        workingStory = {
          ...workingStory,
          updatedAt: Date.now(),
          scenes: workingStory.scenes.map((s) =>
            s.id === scene.id
              ? { ...s, audioDataUrl, audioDuration, audioVoice: voice }
              : s
          ),
        };
        setCurrentStory(workingStory);
        successCount++;
      }
      await saveProject(workingStory);
      await refreshLibrary();
      notify("success", `All ${successCount} scene voices are ready!`);
    } catch (err) {
      notify(
        "error",
        successCount > 0
          ? `Narrated ${successCount} scenes before an error: ${(err as Error)?.message}`
          : (err as Error)?.message || "Could not generate voice narration."
      );
    } finally {
      setGeneratingVoiceId(null);
      setIsGeneratingAllVoices(false);
    }
  };

  const handleRefineScene = async (scene: StoryScene, instruction: string) => {
    if (!currentStory) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/stories/refine-scene`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          heading: scene.heading,
          narration: scene.narration,
          visualPrompt: scene.visualPrompt,
          instruction,
          genre: currentStory.genre,
          language: currentStory.language,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not rewrite scene.");
      handleUpdateScene(scene.id, {
        heading: data.heading,
        narration: data.narration,
        visualPrompt: data.visualPrompt,
        audioDataUrl: undefined,
        audioDuration: undefined,
      });
      notify("success", `Scene ${scene.number} updated with Gemini AI.`);
    } catch (err) {
      notify("error", (err as Error)?.message || "Could not rewrite scene.");
    }
  };

  const handleDownloadScenePng = async (scene: StoryScene) => {
    if (!currentStory) return;
    try {
      const blob = await renderSceneToPngBlob(currentStory, scene, "9:16");
      triggerDownload(blob, safeFileName(currentStory.title, `scene-${scene.number}`, "png"));
      notify("success", `Scene ${scene.number} image downloaded.`);
    } catch (err) {
      notify("error", (err as Error)?.message || "Could not export scene image.");
    }
  };

  const handleShareScenePng = async (scene: StoryScene) => {
    if (!currentStory) return;
    try {
      const blob = await renderSceneToPngBlob(currentStory, scene, "9:16");
      const res = await shareFileOrDownload(
        blob,
        safeFileName(currentStory.title, `scene-${scene.number}`, "png"),
        `${currentStory.title} — Scene ${scene.number}`,
        scene.narration
      );
      notify(
        "success",
        res === "shared" ? "Ready to share!" : "Image saved to your device."
      );
    } catch (err) {
      notify("error", (err as Error)?.message || "Could not share scene image.");
    }
  };

  const handleDownloadSceneAudio = async (scene: StoryScene) => {
    if (!currentStory || !scene.audioDataUrl) return;
    try {
      const blob = await dataUrlToBlob(scene.audioDataUrl);
      triggerDownload(blob, safeFileName(currentStory.title, `scene-${scene.number}-voice`, "wav"));
      notify("success", `Scene ${scene.number} voiceover downloaded.`);
    } catch {
      notify("error", "Could not download audio.");
    }
  };

  const handleShareStoryText = async () => {
    if (!currentStory) return;
    try {
      const result = await shareStoryText(currentStory);
      notify(
        "success",
        result === "shared" ? "Story shared!" : "Story copied to your clipboard."
      );
    } catch {
      notify("error", "Could not share story text.");
    }
  };

  const handleSaveVideoToStory = async (video: SavedVideo) => {
    if (!currentStory) return;
    const updated: StoryProject = {
      ...currentStory,
      updatedAt: Date.now(),
      videos: [video, ...(currentStory.videos || [])].slice(0, 3),
    };
    setCurrentStory(updated);
    await saveProject(updated);
    await refreshLibrary();
  };

  const handleDeleteProject = async (id: string) => {
    await deleteProject(id);
    if (currentStory?.id === id) {
      setCurrentStory(null);
      setActiveTab("library");
    }
    await refreshLibrary();
    notify("info", "Story removed from saved library.");
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FBF9F5] text-[#18181B]">
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <TopBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onNewStory={() => {
          setActiveTab("create");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        hasActiveStory={Boolean(currentStory)}
        savedCount={savedProjects.length}
      />

      <main className="flex-1">
        {activeTab === "create" && (
          <CreateView
            isGenerating={isGenerating}
            onGenerate={handleGenerateStory}
            hasActiveStory={Boolean(currentStory)}
            onOpenStudio={() => setActiveTab("studio")}
            onOpenCartoons={() => {
              setActiveTab("cartoons");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        )}

        {activeTab === "studio" && currentStory && (
          <StoryboardView
            story={currentStory}
            isTranslating={isTranslating}
            isSaving={isSaving}
            generatingVoiceId={generatingVoiceId}
            isGeneratingAllVoices={isGeneratingAllVoices}
            onUpdateStory={handleUpdateStory}
            onUpdateScene={handleUpdateScene}
            onTranslateStory={handleTranslateStory}
            onSaveStory={handleSaveStory}
            onShareText={handleShareStoryText}
            onGenerateVoiceForScene={handleGenerateVoiceForScene}
            onGenerateAllVoices={handleGenerateAllVoices}
            onRefineScene={handleRefineScene}
            onDownloadScenePng={handleDownloadScenePng}
            onShareScenePng={handleShareScenePng}
            onDownloadSceneAudio={handleDownloadSceneAudio}
            onOpenVideoStudio={() => {
              setActiveTab("video");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        )}

        {activeTab === "video" && currentStory && (
          <VideoStudioView
            story={currentStory}
            onSaveVideo={handleSaveVideoToStory}
            onNotify={notify}
            onBackToScenes={() => {
              setActiveTab("studio");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        )}

        {activeTab === "cartoons" && (
          <TalkingFruitsStudio onNotify={notify} />
        )}

        {activeTab === "library" && (
          <LibraryView
            projects={savedProjects}
            onOpenProject={(project) => {
              setCurrentStory(project);
              setActiveTab("studio");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onOpenVideo={(project) => {
              setCurrentStory(project);
              setActiveTab("video");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onDeleteProject={handleDeleteProject}
            onStartCreate={() => setActiveTab("create")}
          />
        )}
      </main>

      <footer className="hidden md:block border-t border-[#E6E2DA] py-6 px-8 text-xs text-[#78716C]">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <span>StoryMaker AI · English &amp; Kiswahili Story Studio</span>
          <span>Stories &amp; media are saved locally on your device.</span>
        </div>
      </footer>

      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        hasActiveStory={Boolean(currentStory)}
        savedCount={savedProjects.length}
      />
    </div>
  );
}
