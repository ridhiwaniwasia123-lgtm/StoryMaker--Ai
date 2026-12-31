import "dotenv/config";
import express, { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated v1beta client for Gemini 3.8 TTS
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ALLOWED_GENRES = ["horror", "romance", "comedy", "adventure", "mystery"] as const;
const ALLOWED_LANGUAGES = ["en", "sw"] as const;
const ALLOWED_VOICES = ["Kore", "Puck", "Charon", "Fenrir", "Zephyr"] as const;
const ALLOWED_CAMERA_MOVES = ["zoom-in", "zoom-out", "pan-left", "pan-right", "drift-up"] as const;
const ALLOWED_EFFECTS = ["rain", "embers", "mist", "sunbeams", "sparkle", "none"] as const;

type Genre = (typeof ALLOWED_GENRES)[number];
type Language = (typeof ALLOWED_LANGUAGES)[number];

const GENRE_CRAFT: Record<Genre, string> = {
  horror:
    "Build eerie suspense, atmospheric sounds, creeping dread, and a chilling twist ending. Keep it thrilling and haunting without gratuitous gore.",
  romance:
    "Write warm emotional chemistry, poetic sensory details, longing, heartfelt dialogue, and a deeply satisfying tender payoff.",
  comedy:
    "Craft witty misunderstandings, playful dialogue, sharp comedic timing, colorful characters, and a hilarious joyful ending.",
  adventure:
    "Deliver brisk momentum, vivid sweeping landscapes, high stakes, courageous choices, and a triumphant breathtaking finale.",
  mystery:
    "Plant clever clues, intriguing red herrings, moody noir tension, sharp deduction, and an unforgettable twist reveal.",
};

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

function extractRetryAfterSeconds(err: unknown, rawMessage: string): number | undefined {
  const e = err as {
    headers?: { get?: (k: string) => string | null; [k: string]: unknown };
    response?: { headers?: { get?: (k: string) => string | null; [k: string]: unknown } };
    error?: { details?: Array<{ retryDelay?: string }> };
    details?: Array<{ retryDelay?: string }>;
  };

  const headerVal =
    e?.headers?.get?.("retry-after") ||
    e?.response?.headers?.get?.("retry-after") ||
    (typeof e?.headers?.["retry-after"] === "string" ? e.headers["retry-after"] : undefined);
  if (headerVal) {
    const secs = Number(headerVal);
    if (Number.isFinite(secs) && secs > 0) return Math.min(120, Math.ceil(secs));
  }

  const details = e?.error?.details || e?.details;
  if (Array.isArray(details)) {
    for (const d of details) {
      if (typeof d?.retryDelay === "string") {
        const match = d.retryDelay.match(/(\d+(?:\.\d+)?)\s*s/i);
        if (match) return Math.min(120, Math.ceil(Number(match[1])));
      }
    }
  }

  const msgMatch = rawMessage.match(/retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*s/i);
  if (msgMatch) return Math.min(120, Math.ceil(Number(msgMatch[1])));

  return undefined;
}

function getApiErrorPayload(err: unknown): {
  status: number;
  message: string;
  code?: string;
  retryAfterSeconds?: number;
} {
  const e = err as { status?: number; message?: string; code?: string; error?: { message?: string; code?: number; status?: string } };
  const rawMessage =
    e?.error?.message || e?.message || "Something went wrong while contacting Gemini AI.";
  const statusCandidate = e?.status || e?.error?.code || 500;
  const status = statusCandidate >= 400 && statusCandidate < 600 ? statusCandidate : 500;

  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 503,
      code: "MISSING_API_KEY",
      message: "Gemini API key is not configured. Please check your Settings > Secrets panel.",
    };
  }
  if (status === 403 || /PERMISSION_DENIED|API_KEY_INVALID/i.test(rawMessage)) {
    return {
      status: 403,
      code: "API_KEY_INVALID",
      message: "Please check your Gemini API key in the Settings > Secrets panel and try again.",
    };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit|too many requests/i.test(rawMessage)) {
    const retryAfterSeconds = extractRetryAfterSeconds(err, rawMessage) ?? 30;
    return {
      status: 429,
      code: "QUOTA_EXCEEDED",
      retryAfterSeconds,
      message: `Free-tier rate limit reached (429). Please wait about ${retryAfterSeconds} seconds before retrying missing audio.`,
    };
  }
  return { status, message: rawMessage };
}

// Serial queue + bounded cache for TTS calls so simultaneous requests never burst the Gemini free tier.
let ttsQueueTail: Promise<void> = Promise.resolve();
let lastTtsCompletedAt = 0;
let ttsRateLimitedUntil = 0;
const MIN_TTS_GAP_MS = 2200;
const TTS_CACHE_MAX = 36;
const TTS_CACHE_TTL_MS = 30 * 60 * 1000;
const ttsCache = new Map<string, { audioBase64: string; mimeType: string; expiresAt: number }>();

class TtsCooldownError extends Error {
  status = 429;
  retryAfterSeconds: number;
  constructor(retryAfterSeconds: number) {
    super(
      `Free-tier rate limit reached (429). Please wait about ${retryAfterSeconds} seconds before retrying missing audio.`
    );
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function getTtsCooldownSeconds(): number {
  const remainingMs = ttsRateLimitedUntil - Date.now();
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

function enqueueTts<T>(task: () => Promise<T>): Promise<T> {
  const run = ttsQueueTail.then(async () => {
    const cooldownSecs = getTtsCooldownSeconds();
    if (cooldownSecs > 0) {
      throw new TtsCooldownError(cooldownSecs);
    }
    const waitMs = Math.max(0, MIN_TTS_GAP_MS - (Date.now() - lastTtsCompletedAt));
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, waitMs));
    }
    const postWaitCooldown = getTtsCooldownSeconds();
    if (postWaitCooldown > 0) {
      throw new TtsCooldownError(postWaitCooldown);
    }
    try {
      return await task();
    } finally {
      lastTtsCompletedAt = Date.now();
    }
  });
  ttsQueueTail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function getCachedTts(key: string): { audioBase64: string; mimeType: string } | null {
  const hit = ttsCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    ttsCache.delete(key);
    return null;
  }
  ttsCache.delete(key);
  ttsCache.set(key, hit);
  return { audioBase64: hit.audioBase64, mimeType: hit.mimeType };
}

function setCachedTts(key: string, audioBase64: string, mimeType: string) {
  if (ttsCache.size >= TTS_CACHE_MAX) {
    const oldestKey = ttsCache.keys().next().value;
    if (oldestKey) ttsCache.delete(oldestKey);
  }
  ttsCache.set(key, { audioBase64, mimeType, expiresAt: Date.now() + TTS_CACHE_TTL_MS });
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 2): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const e = err as { status?: number };
      if (e?.status && e.status >= 400 && e.status < 500 && e.status !== 429) {
        throw err;
      }
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 700 * (i + 1)));
      }
    }
  }
  throw lastError;
}

const STORY_JSON_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "Memorable, evocative story title in the requested language." },
    logline: { type: "string", description: "One crisp compelling hook sentence summarizing the story." },
    setting: { type: "string", description: "Primary place and time setting." },
    mood: { type: "string", description: "2-3 word atmosphere descriptor." },
    characters: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          role: { type: "string" },
        },
        required: ["name", "role"],
      },
    },
    shareCaption: {
      type: "string",
      description: "Engaging short social caption for WhatsApp Status, Instagram Reels, or TikTok in the requested language.",
    },
    hashtags: {
      type: "array",
      items: { type: "string" },
      description: "3 to 5 short hashtags without spaces.",
    },
    scenes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          heading: { type: "string", description: "Short poetic 2-4 word scene title in the requested language." },
          narration: {
            type: "string",
            description: "Vivid, engaging spoken narration paragraph for this scene (35 to 60 words), ideal for voiceover and short video subtitles.",
          },
          visualPrompt: {
            type: "string",
            description: "Rich English cinematic visual description (crisp lighting, sharp focus, vivid colors, clear foreground and background details, action, environment). Never request fog, haze, mist, smoke, or blur.",
          },
          cameraMove: {
            type: "string",
            enum: ["zoom-in", "zoom-out", "pan-left", "pan-right", "drift-up"],
          },
          atmosphereEffect: {
            type: "string",
            enum: ["rain", "embers", "mist", "sunbeams", "sparkle", "none"],
            description: "Prefer 'none' for crystal-clear visibility. Use 'rain', 'embers', or 'sparkle' only when essential to the scene.",
          },
          tintHex: {
            type: "string",
            description: "Subtle moody hex color matching this scene's lighting (e.g. #1E293B, #7C2D12, #0F766E).",
          },
          durationSeconds: {
            type: "number",
            description: "Ideal pacing duration between 6 and 12 seconds.",
          },
        },
        required: [
          "heading",
          "narration",
          "visualPrompt",
          "cameraMove",
          "atmosphereEffect",
          "tintHex",
          "durationSeconds",
        ],
      },
    },
  },
  required: ["title", "logline", "setting", "mood", "characters", "shareCaption", "hashtags", "scenes"],
};

async function startServer() {
  const app = express();

const allowedOrigins = [
  "https://ridhiwaniwasia123-lgtm.github.io",
  "http://localhost:5173",
];

app.use((req: Request, res: Response, next) => {
  const origin = req.headers.origin;

  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  }

  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});

app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post("/api/stories/generate", async (req: Request, res: Response) => {
    try {
      const prompt = sanitizeString(req.body?.prompt, 1200);
      const genreInput = sanitizeString(req.body?.genre, 32).toLowerCase() as Genre;
      const languageInput = sanitizeString(req.body?.language, 8).toLowerCase() as Language;
      const tone = sanitizeString(req.body?.tone, 48) || "cinematic";
      const audience = sanitizeString(req.body?.audience, 48) || "general";
      const rawSceneCount = Number(req.body?.sceneCount);
      const sceneCount = Number.isFinite(rawSceneCount)
        ? Math.min(6, Math.max(3, Math.round(rawSceneCount)))
        : 4;

      if (!ALLOWED_GENRES.includes(genreInput)) {
        return res.status(400).json({ error: "Please select a valid genre." });
      }
      if (!ALLOWED_LANGUAGES.includes(languageInput)) {
        return res.status(400).json({ error: "Please select English or Swahili." });
      }

      const langName = languageInput === "sw" ? "Swahili (Kiswahili sanifu, natural, vivid, idiomatic)" : "English";
      const craft = GENRE_CRAFT[genreInput];

      const systemInstruction = [
        `You are StoryMaker AI, a master storyteller and short-film director fluent in both English and Swahili.`,
        `Write ALL story text fields (title, logline, setting, mood, character roles, shareCaption, scene headings, and scene narration) strictly in ${langName}.`,
        `Write visualPrompt in clear descriptive English specifying razor-sharp focus, vivid natural colors, clear foreground and background detail, and clean physically believable lighting with NO fog, haze, mist, smoke, clouds indoors, or blur.`,
        `Genre direction (${genreInput}): ${craft}`,
        `Tone: ${tone}. Audience: ${audience}.`,
        `Create EXACTLY ${sceneCount} tightly paced scenes with a strong hook in Scene 1, rising tension or heart in the middle, and a memorable ending in Scene ${sceneCount}.`,
        `Keep each scene narration between 32 and 58 words so it sounds natural when read aloud by a voice narrator and fits comfortably in a short social video.`,
        `Vary cameraMove across scenes for cinematic rhythm. Prefer atmosphereEffect "none" for maximum visual clarity (never output "mist" or "sunbeams").`,
        `Never include markdown formatting, emojis inside narration, or meta commentary.`,
      ].join("\n");

      const userPrompt = prompt
        ? `Create an original, exciting ${genreInput} story with ${sceneCount} scenes in ${langName} based on this idea:\n"${prompt}"`
        : `Surprise me with a completely original, unforgettable ${genreInput} story with ${sceneCount} scenes in ${langName}. Feel free to draw from vibrant East African or universal settings that fit the idea naturally.`;

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: "gemini-2.5-flash",
          system_instruction: systemInstruction,
          input: userPrompt,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: STORY_JSON_SCHEMA,
          },
          generation_config: {
            thinking_level: "low",
          },
        })
      );

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new Error("Gemini did not return a story. Please try again.");
      }

      const parsed = JSON.parse(rawText);
      const safeScenes = Array.isArray(parsed.scenes) ? parsed.scenes.slice(0, 6) : [];
      if (safeScenes.length === 0) {
        throw new Error("Story came back without scenes. Please try again.");
      }

      const normalized = {
        title: String(parsed.title || "Untitled Story"),
        logline: String(parsed.logline || ""),
        setting: String(parsed.setting || ""),
        mood: String(parsed.mood || ""),
        genre: genreInput,
        language: languageInput,
        tone,
        audience,
        promptUsed: prompt,
        characters: Array.isArray(parsed.characters)
          ? parsed.characters.slice(0, 5).map((c: { name?: string; role?: string }) => ({
              name: String(c?.name || ""),
              role: String(c?.role || ""),
            }))
          : [],
        shareCaption: String(parsed.shareCaption || ""),
        hashtags: Array.isArray(parsed.hashtags)
          ? parsed.hashtags.slice(0, 6).map((h: unknown) => String(h).replace(/^#/, "").trim()).filter(Boolean)
          : [],
        scenes: safeScenes.map(
          (
            s: {
              heading?: string;
              narration?: string;
              visualPrompt?: string;
              cameraMove?: string;
              atmosphereEffect?: string;
              tintHex?: string;
              durationSeconds?: number;
            },
            idx: number
          ) => ({
            id: `scene-${Date.now()}-${idx}`,
            number: idx + 1,
            heading: String(s?.heading || `Scene ${idx + 1}`),
            narration: String(s?.narration || ""),
            visualPrompt: String(s?.visualPrompt || ""),
            cameraMove: ALLOWED_CAMERA_MOVES.includes(s?.cameraMove as (typeof ALLOWED_CAMERA_MOVES)[number])
              ? s.cameraMove
              : ALLOWED_CAMERA_MOVES[idx % ALLOWED_CAMERA_MOVES.length],
            atmosphereEffect:
              s?.atmosphereEffect === "mist" || s?.atmosphereEffect === "sunbeams"
                ? "none"
                : ALLOWED_EFFECTS.includes(s?.atmosphereEffect as (typeof ALLOWED_EFFECTS)[number])
                ? s.atmosphereEffect
                : "none",
            tintHex: /^#[0-9a-fA-F]{6}$/.test(String(s?.tintHex || "")) ? String(s.tintHex) : "#1E293B",
            durationSeconds:
              typeof s?.durationSeconds === "number" && Number.isFinite(s.durationSeconds)
                ? Math.min(16, Math.max(5, Math.round(s.durationSeconds)))
                : 8,
          })
        ),
      };

      res.json(normalized);
    } catch (err) {
      const payload = getApiErrorPayload(err);
      res.status(payload.status).json({ error: payload.message, code: payload.code });
    }
  });

  app.post("/api/stories/refine-scene", async (req: Request, res: Response) => {
    try {
      const heading = sanitizeString(req.body?.heading, 120);
      const narration = sanitizeString(req.body?.narration, 1200);
      const visualPrompt = sanitizeString(req.body?.visualPrompt, 800);
      const instruction = sanitizeString(req.body?.instruction, 500);
      const genre = sanitizeString(req.body?.genre, 32) || "adventure";
      const language = sanitizeString(req.body?.language, 8) === "sw" ? "Swahili" : "English";

      if (!instruction) {
        return res.status(400).json({ error: "Please write how you want to improve this scene." });
      }

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: "gemini-2.5-flash",
          system_instruction: `You are editing one scene of a ${genre} short story written in ${language}. Keep heading and narration strictly in ${language} and visualPrompt in English with razor-sharp focus, vivid colors, clear foreground/background detail, and clean lighting (no fog, haze, mist, smoke, or blur). Keep narration between 30 and 65 words, vivid and ready for voice narration.`,
          input: `Current heading: ${heading}\nCurrent narration: ${narration}\nCurrent visual direction: ${visualPrompt}\n\nRequested change: ${instruction}`,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                heading: { type: "string" },
                narration: { type: "string" },
                visualPrompt: { type: "string" },
              },
              required: ["heading", "narration", "visualPrompt"],
            },
          },
          generation_config: {
            thinking_level: "low",
          },
        })
      );

      const text = interaction.output_text?.trim();
      if (!text) {
        throw new Error("Could not refine this scene right now.");
      }
      const parsed = JSON.parse(text);
      res.json({
        heading: String(parsed.heading || heading),
        narration: String(parsed.narration || narration),
        visualPrompt: String(parsed.visualPrompt || visualPrompt),
      });
    } catch (err) {
      const payload = getApiErrorPayload(err);
      res.status(payload.status).json({ error: payload.message, code: payload.code });
    }
  });

  app.post("/api/stories/translate", async (req: Request, res: Response) => {
    try {
      const targetLanguage = sanitizeString(req.body?.targetLanguage, 8).toLowerCase() as Language;
      const story = req.body?.story;
      if (!ALLOWED_LANGUAGES.includes(targetLanguage) || !story || !Array.isArray(story.scenes)) {
        return res.status(400).json({ error: "Invalid story translation request." });
      }

      const langName = targetLanguage === "sw" ? "natural, expressive Swahili (Kiswahili sanifu)" : "natural, expressive English";

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: "gemini-2.5-flash",
          system_instruction: `Translate this story JSON into ${langName}. Preserve the exact emotional tone, pacing, and number of scenes. Keep each narration spoken-word ready (no emojis, no markdown).`,
          input: JSON.stringify({
            title: story.title,
            logline: story.logline,
            setting: story.setting,
            mood: story.mood,
            shareCaption: story.shareCaption,
            characters: story.characters,
            scenes: story.scenes.map((s: { heading: string; narration: string }) => ({
              heading: s.heading,
              narration: s.narration,
            })),
          }),
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                title: { type: "string" },
                logline: { type: "string" },
                setting: { type: "string" },
                mood: { type: "string" },
                shareCaption: { type: "string" },
                characters: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      name: { type: "string" },
                      role: { type: "string" },
                    },
                    required: ["name", "role"],
                  },
                },
                scenes: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      heading: { type: "string" },
                      narration: { type: "string" },
                    },
                    required: ["heading", "narration"],
                  },
                },
              },
              required: ["title", "logline", "setting", "mood", "shareCaption", "characters", "scenes"],
            },
          },
          generation_config: {
            thinking_level: "low",
          },
        })
      );

      const text = interaction.output_text?.trim();
      if (!text) {
        throw new Error("Translation returned empty output.");
      }
      const translated = JSON.parse(text);
      res.json({ targetLanguage, translated });
    } catch (err) {
      const payload = getApiErrorPayload(err);
      res.status(payload.status).json({ error: payload.message, code: payload.code });
    }
  });

  app.post("/api/audio/narrate", async (req: Request, res: Response) => {
    try {
      const text = sanitizeString(req.body?.text, 1800);
      const language = sanitizeString(req.body?.language, 8) === "sw" ? "sw" : "en";
      const voiceInput = sanitizeString(req.body?.voice, 32);
      const voice = ALLOWED_VOICES.includes(voiceInput as (typeof ALLOWED_VOICES)[number])
        ? voiceInput
        : "Kore";
      const style =
        sanitizeString(req.body?.style, 160) ||
        (language === "sw"
          ? "Warm, expressive East African storyteller with clear pacing"
          : "Warm, engaging cinema storyteller with clear pacing");

      if (!text) {
        return res.status(400).json({ error: "Text is required to generate narration." });
      }

      const cacheKey = `${language}|${voice}|${style}|${text}`;
      const cached = getCachedTts(cacheKey);
      if (cached) {
        return res.json({
          audioBase64: cached.audioBase64,
          mimeType: cached.mimeType,
          voice,
          language,
          cached: true,
        });
      }

      const activeCooldown = getTtsCooldownSeconds();
      if (activeCooldown > 0) {
        res.setHeader("Retry-After", String(activeCooldown));
        return res.status(429).json({
          error: `Free-tier rate limit reached (429). Please wait about ${activeCooldown} seconds before retrying missing audio.`,
          code: "QUOTA_EXCEEDED",
          retryAfterSeconds: activeCooldown,
        });
      }

      const callTts = async (includeLanguage: boolean) => {
        const speechConfigEntry: { voice: string; language?: string } = { voice };
        if (includeLanguage) {
          speechConfigEntry.language = language === "sw" ? "sw-KE" : "en-US";
        }
        return audioAi.interactions.create({
          model: "gemini-3.8-flash-lite-tts",
          input: [
            {
              type: "text",
              text,
              annotations: [
                {
                  type: "speech_metadata",
                  style,
                },
              ],
            },
          ],
          response_format: { type: "audio" },
          generation_config: {
            speech_config: [speechConfigEntry],
          },
          store: false,
        });
      };

      // Strictly serialize Gemini TTS calls (1 at a time) and never blind-retry 429 quota errors.
      const interaction = await enqueueTts(async () => {
        try {
          return await callTts(true);
        } catch (firstErr) {
          const msg = String((firstErr as { message?: string })?.message || "");
          const status = (firstErr as { status?: number })?.status;
          if (status !== 429 && /language|locale|invalid_argument/i.test(msg)) {
            return await callTts(false);
          }
          throw firstErr;
        }
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        throw new Error("Voice narration could not be generated for this scene.");
      }

      const mimeType = audio.mime_type || "audio/wav";
      setCachedTts(cacheKey, audio.data, mimeType);

      res.json({
        audioBase64: audio.data,
        mimeType,
        voice,
        language,
        cached: false,
      });
    } catch (err) {
      const payload = getApiErrorPayload(err);
      if (payload.status === 429) {
        const retrySecs = payload.retryAfterSeconds ?? 30;
        if (!(err instanceof TtsCooldownError)) {
          ttsRateLimitedUntil = Date.now() + Math.min(retrySecs, 90) * 1000;
        }
        res.setHeader("Retry-After", String(retrySecs));
      }
      res.status(payload.status).json({
        error: payload.message,
        code: payload.code,
        retryAfterSeconds: payload.retryAfterSeconds,
      });
    }
  });

  const ALLOWED_FRUITS = ["mango", "banana", "watermelon", "orange", "apple", "pineapple"] as const;
  const ALLOWED_CARTOON_STYLES = ["sunny_kitchen", "tropical_beach", "fruit_market", "party_disco", "modern_cafe", "city_plaza"] as const;
  const ALLOWED_EMOTIONS = ["happy", "laugh", "excited", "surprised", "cheeky", "shy"] as const;
  const ALLOWED_ACTIONS = ["talk", "walk", "run", "dance", "laugh", "jump", "wave", "celebrate"] as const;
  const ALLOWED_REACTIONS = ["idle", "laugh", "dance", "wave", "clap", "bounce"] as const;

  const FRUIT_NAMES_MAP: Record<string, { en: string; sw: string }> = {
    mango: { en: "Mango", sw: "Embe" },
    banana: { en: "Banana", sw: "Ndizi" },
    watermelon: { en: "Watermelon", sw: "Tikiti" },
    orange: { en: "Orange", sw: "Chungwa" },
    apple: { en: "Apple", sw: "Tofaa" },
    pineapple: { en: "Pineapple", sw: "Nanasi" },
  };

  app.post("/api/cartoons/generate", async (req: Request, res: Response) => {
    try {
      const prompt = sanitizeString(req.body?.prompt, 900);
      const languageInput = sanitizeString(req.body?.language, 8).toLowerCase() === "sw" ? "sw" : "en";
      const styleInput = sanitizeString(req.body?.styleId, 32) as (typeof ALLOWED_CARTOON_STYLES)[number];
      const styleId = ALLOWED_CARTOON_STYLES.includes(styleInput) ? styleInput : "sunny_kitchen";

      const rawCast: unknown[] = Array.isArray(req.body?.cast) ? req.body.cast : ["mango", "banana"];
      const filteredCast: (typeof ALLOWED_FRUITS)[number][] = rawCast
        .map((c: unknown) => String(c || "").toLowerCase().trim())
        .filter((c: string): c is (typeof ALLOWED_FRUITS)[number] =>
          (ALLOWED_FRUITS as readonly string[]).includes(c)
        );
      const cast: (typeof ALLOWED_FRUITS)[number][] = Array.from(new Set(filteredCast)).slice(0, 4);

      if (cast.length < 2) {
        return res.status(400).json({ error: "Please choose at least 2 fruit characters." });
      }

      const rawScenes = Number(req.body?.sceneCount);
      const sceneCount = Number.isFinite(rawScenes)
        ? Math.min(5, Math.max(3, Math.round(rawScenes)))
        : 3;

      const langName =
        languageInput === "sw"
          ? "Swahili (Kiswahili sanifu, playful, hilarious, natural everyday speech)"
          : "English (playful, witty, kid-safe cartoon comedy)";

      const castDescriptions = cast
        .map((id) => `${id} (called "${languageInput === "sw" ? FRUIT_NAMES_MAP[id].sw : FRUIT_NAMES_MAP[id].en}")`)
        .join(", ");

      const systemInstruction = [
        `You are a comedy writer for "Talking Fruits Cartoon Studio", creating adorable, hilarious short 3D animated fruit cartoons.`,
        `Language: ${langName}. Write title, tagline, scene headings, actionSummary, and ALL spoken dialogue lines strictly in ${langName}.`,
        `Featured cast (ONLY use these speakerIds, or "narrator" sparingly for scene openings): ${castDescriptions}.`,
        `Setting world style: ${styleId.replace(/_/g, " ")} (ground physical blocking, props, and dialogue naturally in this location).`,
        `Create EXACTLY ${sceneCount} lively cartoon scenes.`,
        `Each scene MUST contain 3 snappy spoken lines (short, punchy, 6 to 18 words each) with natural, story-motivated acting like a theatrical animated film.`,
        `Use purposeful actions ("talk", "walk", "run", "laugh", "wave", "celebrate", "dance" ONLY if the story explicitly calls for dancing or jumping) and clear listener reactions ("idle", "nod", "clap", "laugh").`,
        `No markdown, no emojis inside spoken text, no offensive humor — fun for all ages!`,
      ].join("\n");

      const userPrompt = prompt
        ? `Write a funny ${sceneCount}-scene talking fruits cartoon in ${langName} starring ${cast.join(", ")} about:\n"${prompt}"`
        : `Surprise me with a hilarious, memorable ${sceneCount}-scene talking fruits cartoon in ${langName} starring ${cast.join(", ")}!`;

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: "gemini-2.5-flash",
          system_instruction: systemInstruction,
          input: userPrompt,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                title: { type: "string" },
                tagline: { type: "string" },
                scenes: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      heading: { type: "string" },
                      actionSummary: { type: "string" },
                      lines: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            speakerId: {
                              type: "string",
                              enum: [...cast, "narrator"],
                            },
                            text: { type: "string" },
                            emotion: {
                              type: "string",
                              enum: [...ALLOWED_EMOTIONS],
                            },
                            action: {
                              type: "string",
                              enum: [...ALLOWED_ACTIONS],
                            },
                            otherAction: {
                              type: "string",
                              enum: [...ALLOWED_REACTIONS],
                            },
                            durationSeconds: { type: "number" },
                          },
                          required: [
                            "speakerId",
                            "text",
                            "emotion",
                            "action",
                            "otherAction",
                            "durationSeconds",
                          ],
                        },
                      },
                    },
                    required: ["heading", "actionSummary", "lines"],
                  },
                },
              },
              required: ["title", "tagline", "scenes"],
            },
          },
          generation_config: {
            thinking_level: "low",
          },
        })
      );

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new Error("Could not generate cartoon script right now.");
      }
      const parsed = JSON.parse(rawText);
      const rawSceneList = Array.isArray(parsed.scenes) ? parsed.scenes.slice(0, 5) : [];
      if (rawSceneList.length === 0) {
        throw new Error("Cartoon script returned no scenes. Please try again.");
      }

      const now = Date.now();
      const scenes = rawSceneList.map(
        (
          sc: {
            heading?: string;
            actionSummary?: string;
            lines?: Array<{
              speakerId?: string;
              text?: string;
              emotion?: string;
              action?: string;
              otherAction?: string;
              durationSeconds?: number;
            }>;
          },
          sIdx: number
        ) => ({
          id: `cscene-${now}-${sIdx}`,
          number: sIdx + 1,
          heading: String(sc?.heading || `Scene ${sIdx + 1}`),
          actionSummary: String(sc?.actionSummary || ""),
          lines: (Array.isArray(sc?.lines) ? sc.lines : []).slice(0, 5).map((ln, lIdx) => {
            const sp = String(ln?.speakerId || cast[lIdx % cast.length]).toLowerCase();
            const safeSpeaker =
              sp === "narrator" || cast.includes(sp as (typeof ALLOWED_FRUITS)[number])
                ? sp
                : cast[lIdx % cast.length];
            const safeEmo = ALLOWED_EMOTIONS.includes(ln?.emotion as (typeof ALLOWED_EMOTIONS)[number])
              ? ln.emotion
              : "happy";
            const safeAct = ALLOWED_ACTIONS.includes(ln?.action as (typeof ALLOWED_ACTIONS)[number])
              ? ln.action
              : "talk";
            const safeOther = ALLOWED_REACTIONS.includes(ln?.otherAction as (typeof ALLOWED_REACTIONS)[number])
              ? ln.otherAction
              : "idle";
            const textStr = String(ln?.text || "").trim();
            const wordEst = Math.max(2.6, Math.min(8, textStr.split(/\s+/).length * 0.44 + 1.2));
            return {
              id: `cline-${now}-${sIdx}-${lIdx}`,
              speakerId: safeSpeaker,
              text: textStr,
              emotion: safeEmo,
              action: safeAct,
              otherAction: safeOther,
              durationSeconds:
                typeof ln?.durationSeconds === "number" && Number.isFinite(ln.durationSeconds)
                  ? Math.min(9, Math.max(2.8, Math.round(ln.durationSeconds * 10) / 10))
                  : Math.round(wordEst * 10) / 10,
            };
          }),
        })
      );

      res.json({
        title: String(parsed.title || "Talking Fruits Adventure"),
        tagline: String(parsed.tagline || ""),
        language: languageInput,
        styleId,
        cast,
        promptUsed: prompt,
        scenes,
      });
    } catch (err) {
      const payload = getApiErrorPayload(err);
      res.status(payload.status).json({ error: payload.message, code: payload.code });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`StoryMaker AI server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
