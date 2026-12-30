export type GenreId = "horror" | "romance" | "comedy" | "adventure" | "mystery";
export type StoryLanguage = "en" | "sw";
export type CameraMove = "zoom-in" | "zoom-out" | "pan-left" | "pan-right" | "drift-up";
export type AtmosphereEffect = "rain" | "embers" | "mist" | "sunbeams" | "sparkle" | "none";
export type VoiceId = "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
export type VideoFormat = "9:16" | "16:9";
export type AppTab = "create" | "studio" | "video" | "cartoons" | "library";

export interface StoryCharacter {
  name: string;
  role: string;
}

export interface StoryScene {
  id: string;
  number: number;
  heading: string;
  narration: string;
  visualPrompt: string;
  cameraMove: CameraMove;
  atmosphereEffect: AtmosphereEffect;
  tintHex: string;
  durationSeconds: number;
  /** Backdrop URL: either one of our generated genre artwork paths or a user-uploaded data URL */
  imageUrl?: string;
  /** True if the user uploaded a custom photo for this scene */
  isCustomImage?: boolean;
  /** Data URL of generated Gemini TTS WAV audio */
  audioDataUrl?: string;
  /** Actual decoded audio duration in seconds */
  audioDuration?: number;
  /** Voice used when generating audio */
  audioVoice?: VoiceId;
}

export interface SavedVideo {
  id: string;
  createdAt: number;
  format: VideoFormat;
  durationSeconds: number;
  mimeType: string;
  blob: Blob;
  includesAudio: boolean;
}

export interface StoryProject {
  id: string;
  createdAt: number;
  updatedAt: number;
  title: string;
  logline: string;
  setting: string;
  mood: string;
  genre: GenreId;
  language: StoryLanguage;
  tone: string;
  audience: string;
  promptUsed: string;
  characters: StoryCharacter[];
  shareCaption: string;
  hashtags: string[];
  scenes: StoryScene[];
  preferredVoice: VoiceId;
  preferredStyle: string;
  videos?: SavedVideo[];
}

export interface GenreMeta {
  id: GenreId;
  label: string;
  swLabel: string;
  description: string;
  backdropUrl: string;
  fallbackGradient: string;
  defaultTint: string;
  defaultEffect: AtmosphereEffect;
  startersEn: string[];
  startersSw: string[];
}

export const GENRES: GenreMeta[] = [
  {
    id: "adventure",
    label: "Adventure",
    swLabel: "Matukio",
    description: "Bold journeys, sweeping vistas, and high-stakes discoveries.",
    backdropUrl: `${import.meta.env.BASE_URL}src/assets/images/genre_adventure_backdrop_1798476442933.jpg`,
    fallbackGradient: "linear-gradient(135deg, #292524 0%, #92400E 55%, #065F46 100%)",
    defaultTint: "#78350F",
    defaultEffect: "none",
    startersEn: [
      "Two siblings follow an old brass map across the Rift Valley before the rainy season floods the canyon.",
      "A young boat builder races against a storm to rescue a stranded island village.",
    ],
    startersSw: [
      "Ndugu wawili wanafuata ramani ya zamani kuvuka Bonde la Ufa kabla mvua kubwa haijafurika mto.",
      "Msichana shujaa anasafiri milimani kutafuta dawa ya kuokoa kijiji chake.",
    ],
  },
  {
    id: "horror",
    label: "Horror",
    swLabel: "Kutisha",
    description: "Midnight tension, eerie shadows, and spine-tingling twists.",
    backdropUrl: `${import.meta.env.BASE_URL}src/assets/images/genre_horror_backdrop_1798476441510.jpg`,
    fallbackGradient: "linear-gradient(135deg, #090D16 0%, #1E293B 60%, #0F172A 100%)",
    defaultTint: "#0F172A",
    defaultEffect: "rain",
    startersEn: [
      "The coastal lighthouse beam keeps switching on every night at 3 AM—even though the keeper vanished ten years ago.",
      "A late-night bus picks up one silent passenger whose shadow never moves with the streetlights.",
    ],
    startersSw: [
      "Taa ya mnara wa pwani inawaka kila usiku saa tisa kamili, ingawa mlinzi alipotea miaka kumi iliyopita.",
      "Basi la usiku linambeba abiria mmoja mkimya ambaye kivuli chake hakisogei.",
    ],
  },
  {
    id: "romance",
    label: "Romance",
    swLabel: "Mapenzi",
    description: "Golden-hour chemistry, heartfelt vows, and tender reunions.",
    backdropUrl: `${import.meta.env.BASE_URL}src/assets/images/genre_romance_backdrop_1798476442377.jpg`,
    fallbackGradient: "linear-gradient(135deg, #431407 0%, #9A3412 50%, #BE185D 100%)",
    defaultTint: "#7C2D12",
    defaultEffect: "sparkle",
    startersEn: [
      "A florist and a seaside musician keep leaving anonymous handwritten notes inside each other's bicycle baskets.",
      "Two childhood friends meet by chance on a sunset dhow ten years after promising to return.",
    ],
    startersSw: [
      "Muuzaji wa maua na mwanamuziki wa pwani wanatumiana barua za siri bila kujua majina yao.",
      "Marafiki wawili wa utotoni wanakutana tena baharini wakati wa machweo baada ya miaka kumi.",
    ],
  },
  {
    id: "comedy",
    label: "Comedy",
    swLabel: "Vichekesho",
    description: "Clever mix-ups, lively characters, and joyful laughs.",
    backdropUrl: `${import.meta.env.BASE_URL}src/assets/images/genre_comedy_backdrop_1798476442374.jpg`,
    fallbackGradient: "linear-gradient(135deg, #B45309 0%, #D97706 50%, #0369A1 100%)",
    defaultTint: "#92400E",
    defaultEffect: "none",
    startersEn: [
      "An uncle promises to guard the prize wedding cake during a chaotic market parade—and accidentally enters it into a race.",
      "A talking parrot ruins every secret plan in the neighborhood tea shop.",
    ],
    startersSw: [
      "Mjomba anaahidi kulinda keki ya harusi sokoni lakini anajikuta ameishiriki kwenye mashindano ya baiskeli.",
      "Kasuku mmoja mkorofi anafichua siri zote za kibanda cha chai kijijini.",
    ],
  },
  {
    id: "mystery",
    label: "Mystery",
    swLabel: "Fumbo",
    description: "Clever clues, lantern-lit alleys, and sharp reveals.",
    backdropUrl: `${import.meta.env.BASE_URL}src/assets/images/genre_mystery_backdrop_1798476443348.jpg`,
    fallbackGradient: "linear-gradient(135deg, #0F172A 0%, #1E3A5F 60%, #78350F 100%)",
    defaultTint: "#1E293B",
    defaultEffect: "none",
    startersEn: [
      "Every morning a carved wooden key appears on the tailor's doorstep, each engraved with a different hour.",
      "A priceless family watch vanishes during a rooftop dinner—and only the blind clockmaker heard the clue.",
    ],
    startersSw: [
      "Kila asubuhi ufunguo wa mbao unawekwa mlangoni pa fundi cherehani ukiwa na namba ya saa tofauti.",
      "Saa ya dhahabu ya familia inapotea wakati wa chakula cha usiku na ni mmoja tu aliyesikia ukweli.",
    ],
  },
];

export const GENRE_MAP: Record<GenreId, GenreMeta> = GENRES.reduce(
  (acc, g) => {
    acc[g.id] = g;
    return acc;
  },
  {} as Record<GenreId, GenreMeta>
);

export const VOICE_OPTIONS: { id: VoiceId; name: string; character: string }[] = [
  { id: "Kore", name: "Kore", character: "Warm, poised narrator" },
  { id: "Puck", name: "Puck", character: "Bright, lively storyteller" },
  { id: "Charon", name: "Charon", character: "Deep, dramatic voice" },
  { id: "Zephyr", name: "Zephyr", character: "Soft, gentle & expressive" },
  { id: "Fenrir", name: "Fenrir", character: "Bold, energetic lead" },
];

export const NARRATION_STYLES = [
  { id: "cinematic", label: "Cinema narrator", cue: "Warm, cinematic film storyteller with clear pacing and natural pauses" },
  { id: "dramatic", label: "Suspenseful", cue: "Dramatic, suspenseful, slow tension building, clear articulation" },
  { id: "heartfelt", label: "Tender & emotional", cue: "Soft, tender, warm and emotionally expressive voice" },
  { id: "playful", label: "Playful & witty", cue: "Upbeat, lively, playful comedic storyteller with bright energy" },
  { id: "bedtime", label: "Calm bedtime", cue: "Calm, gentle, soothing evening storyteller" },
];

export const TONE_OPTIONS = [
  { id: "cinematic", label: "Cinematic" },
  { id: "emotional", label: "Emotional" },
  { id: "suspenseful", label: "Suspenseful" },
  { id: "funny", label: "Light & funny" },
  { id: "inspiring", label: "Inspiring" },
];

export const CAMERA_LABELS: Record<CameraMove, string> = {
  "zoom-in": "Slow zoom in",
  "zoom-out": "Slow zoom out",
  "pan-left": "Pan left",
  "pan-right": "Pan right",
  "drift-up": "Drift upward",
};

export const EFFECT_LABELS: Record<AtmosphereEffect, string> = {
  none: "Clean frame",
  rain: "Midnight rain",
  embers: "Rising embers",
  mist: "Clean frame",
  sunbeams: "Clean frame",
  sparkle: "Pinpoint glints",
};
