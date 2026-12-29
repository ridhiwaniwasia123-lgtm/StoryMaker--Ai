import { useEffect, useRef } from "react";
import { GENRE_MAP, StoryProject, StoryScene } from "../types/story";
import { loadImageCached, renderStoryFrame } from "../lib/sceneCanvas";

interface SceneCanvasPreviewProps {
  story: StoryProject;
  scene: StoryScene;
  width?: number;
  height?: number;
  className?: string;
  showSubtitles?: boolean;
  showSceneLabel?: boolean;
  progress?: number;
}

export function SceneCanvasPreview({
  story,
  scene,
  width = 640,
  height = 480,
  className = "w-full h-full object-cover",
  showSubtitles = true,
  showSceneLabel = true,
  progress = 0.4,
}: SceneCanvasPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const url = scene.imageUrl || GENRE_MAP[story.genre].backdropUrl;

    // Paint immediately with fallback gradient so frame never flashes blank
    renderStoryFrame({
      ctx,
      width,
      height,
      story,
      scene,
      image: null,
      progress,
      timeSec: scene.number * 1.9,
      showSubtitles,
      showSceneLabel,
    });

    loadImageCached(url).then((img) => {
      if (cancelled || !img) return;
      renderStoryFrame({
        ctx,
        width,
        height,
        story,
        scene,
        image: img,
        progress,
        timeSec: scene.number * 1.9,
        showSubtitles,
        showSceneLabel,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [story.genre, story.language, story.title, scene, width, height, showSubtitles, showSceneLabel, progress]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      aria-label={`Visual frame for scene ${scene.number}: ${scene.heading}`}
      className={className}
    />
  );
}
