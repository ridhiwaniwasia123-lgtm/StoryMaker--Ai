import { StoryProject } from "../types/story";

export function safeFileName(title: string, suffix: string, ext: string): string {
  const clean = (title || "storymaker")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${clean || "story"}-${suffix}.${ext}`;
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return await res.blob();
}

export function formatStoryAsText(story: StoryProject): string {
  const header = `${story.title}\n${story.logline}\n\n`;
  const body = story.scenes
    .map((s) => `${story.language === "sw" ? "Sehemu" : "Scene"} ${s.number}: ${s.heading}\n${s.narration}`)
    .join("\n\n");
  const footer = story.hashtags.length
    ? `\n\n${story.hashtags.map((h) => `#${h}`).join(" ")}`
    : "";
  return `${header}${body}${footer}`;
}

export async function shareFileOrDownload(
  blob: Blob,
  filename: string,
  title: string,
  text?: string
): Promise<"shared" | "downloaded"> {
  const file = new File([blob], filename, { type: blob.type || "application/octet-stream" });

  if (typeof navigator !== "undefined" && navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title, text });
      return "shared";
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") {
        return "shared";
      }
    }
  }

  triggerDownload(blob, filename);
  return "downloaded";
}

export async function shareStoryText(story: StoryProject): Promise<"shared" | "copied"> {
  const text = formatStoryAsText(story);
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ title: story.title, text });
      return "shared";
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") {
        return "shared";
      }
    }
  }

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return "copied";
  }

  const ta = document.createElement("textarea");
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  document.body.removeChild(ta);
  return "copied";
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function getAudioDurationFromDataUrl(dataUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      resolve(Number.isFinite(audio.duration) ? audio.duration : 8);
    };
    audio.onerror = () => resolve(8);
    audio.src = dataUrl;
  });
}
