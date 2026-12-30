import { SavedVideo, StoryLanguage, VoiceId } from "./story";

export type FruitId = "mango" | "banana" | "watermelon" | "orange" | "apple" | "pineapple";
export type CartoonStyleId =
  | "sunny_kitchen"
  | "tropical_beach"
  | "fruit_market"
  | "party_disco"
  | "modern_cafe"
  | "city_plaza";
export type CartoonEmotion = "happy" | "laugh" | "excited" | "surprised" | "cheeky" | "shy";
export type CartoonAction = "talk" | "walk" | "run" | "dance" | "laugh" | "jump" | "wave" | "celebrate";
export type ReactionAction = "idle" | "laugh" | "dance" | "wave" | "clap" | "bounce";
export type CartoonCameraMode = "auto" | "wide" | "medium" | "twoshot" | "closeup" | "tracking" | "low";

export interface FruitCharacterMeta {
  id: FruitId;
  nameEn: string;
  nameSw: string;
  personality: string;
  portraitUrl: string;
  primaryColor: string;
  secondaryColor: string;
  cheekColor: string;
  shoeColor: string;
  limbColor: string;
  voice: VoiceId;
  voiceStyle: string;
  hasGloves: boolean;
}

export const FRUIT_CHARACTERS: FruitCharacterMeta[] = [
  {
    id: "mango",
    nameEn: "Mango",
    nameSw: "Embe",
    personality: "Cheerful optimist & adventure starter",
    portraitUrl: `${import.meta.env.BASE_URL}src/assets/images/fruit_3d_mango_1798484948290.jpg`,
    primaryColor: "#F59E0B",
    secondaryColor: "#EF4444",
    cheekColor: "#FB7185",
    shoeColor: "#F5F5F4",
    limbColor: "#D97706",
    voice: "Puck",
    voiceStyle: "Bright, cheerful, cheeky animated cartoon friend with playful energy",
    hasGloves: false,
  },
  {
    id: "banana",
    nameEn: "Banana",
    nameSw: "Ndizi",
    personality: "Goofy dancer & non-stop joker",
    portraitUrl: `${import.meta.env.BASE_URL}src/assets/images/fruit_3d_banana_1798484950536.jpg`,
    primaryColor: "#FACC15",
    secondaryColor: "#CA8A04",
    cheekColor: "#FB7185",
    shoeColor: "#0D9488",
    limbColor: "#EAB308",
    voice: "Fenrir",
    voiceStyle: "Goofy, bouncy, energetic funny cartoon joker who laughs easily",
    hasGloves: true,
  },
  {
    id: "watermelon",
    nameEn: "Watermelon",
    nameSw: "Tikiti",
    personality: "Big-hearted friend with loud belly laughs",
    portraitUrl: `${import.meta.env.BASE_URL}src/assets/images/fruit_3d_watermelon_1798484949237.jpg`,
    primaryColor: "#F43F5E",
    secondaryColor: "#16A34A",
    cheekColor: "#FB7185",
    shoeColor: "#FACC15",
    limbColor: "#16A34A",
    voice: "Charon",
    voiceStyle: "Warm, jolly, booming cartoon buddy with big hearty laughter",
    hasGloves: false,
  },
  {
    id: "orange",
    nameEn: "Orange",
    nameSw: "Chungwa",
    personality: "Sparkly cheerleader full of surprises",
    portraitUrl: `${import.meta.env.BASE_URL}src/assets/images/fruit_3d_orange_1798484949312.jpg`,
    primaryColor: "#FB923C",
    secondaryColor: "#EA580C",
    cheekColor: "#F43F5E",
    shoeColor: "#DC2626",
    limbColor: "#EA580C",
    voice: "Zephyr",
    voiceStyle: "Sweet, bubbly, excited animated cartoon voice full of joy",
    hasGloves: true,
  },
  {
    id: "apple",
    nameEn: "Apple",
    nameSw: "Tofaa",
    personality: "Clever planner with witty comebacks",
    portraitUrl: `${import.meta.env.BASE_URL}src/assets/images/fruit_3d_apple_1798484950119.jpg`,
    primaryColor: "#DC2626",
    secondaryColor: "#991B1B",
    cheekColor: "#FCA5A5",
    shoeColor: "#2563EB",
    limbColor: "#B91C1C",
    voice: "Kore",
    voiceStyle: "Witty, smart, playful animated cartoon voice with crisp comedic timing",
    hasGloves: false,
  },
  {
    id: "pineapple",
    nameEn: "Pineapple",
    nameSw: "Nanasi",
    personality: "Cool groovy star with spiky crown moves",
    portraitUrl: `${import.meta.env.BASE_URL}src/assets/images/fruit_3d_pineapple_1798484950913.jpg`,
    primaryColor: "#FBBF24",
    secondaryColor: "#B45309",
    cheekColor: "#FB7185",
    shoeColor: "#EA580C",
    limbColor: "#92400E",
    voice: "Puck",
    voiceStyle: "Playful, cool, rhythmic cartoon dance star full of swagger",
    hasGloves: true,
  },
];

export const FRUIT_MAP: Record<FruitId, FruitCharacterMeta> = FRUIT_CHARACTERS.reduce(
  (acc, f) => {
    acc[f.id] = f;
    return acc;
  },
  {} as Record<FruitId, FruitCharacterMeta>
);

export interface CartoonStyleMeta {
  id: CartoonStyleId;
  label: string;
  swLabel: string;
  description: string;
  skyTop: string;
  skyBottom: string;
  groundColor: string;
  accentColor: string;
}

export const CARTOON_STYLES: CartoonStyleMeta[] = [
  {
    id: "sunny_kitchen",
    label: "Sunny Kitchen",
    swLabel: "Jiko la Jua",
    description: "Warm morning counter with sunlit window & bunting.",
    skyTop: "#FEF3C7",
    skyBottom: "#FFEDD5",
    groundColor: "#B45309",
    accentColor: "#EA580C",
  },
  {
    id: "tropical_beach",
    label: "Tropical Beach",
    swLabel: "Ufukwe wa Joto",
    description: "Palm trees, sparkling waves & dancing on golden sand.",
    skyTop: "#38BDF8",
    skyBottom: "#BAE6FD",
    groundColor: "#FCD34D",
    accentColor: "#0D9488",
  },
  {
    id: "fruit_market",
    label: "Fruit Market",
    swLabel: "Soko la Matunda",
    description: "Striped colorful awnings, flags & lively town vibe.",
    skyTop: "#7DD3FC",
    skyBottom: "#FEF9C3",
    groundColor: "#D6D3D1",
    accentColor: "#DC2626",
  },
  {
    id: "party_disco",
    label: "Dance Party",
    swLabel: "Sherehe ya Ngoma",
    description: "Warm spotlights, confetti & glowing bouncing floor.",
    skyTop: "#312E81",
    skyBottom: "#581C87",
    groundColor: "#1E1B4B",
    accentColor: "#F59E0B",
  },
  {
    id: "modern_cafe",
    label: "Modern Café",
    swLabel: "Mkahawa wa Kisasa",
    description: "Warm walnut bistro, marble tables, espresso cups & sunlit windows.",
    skyTop: "#BAE6FD",
    skyBottom: "#FEF3C7",
    groundColor: "#78350F",
    accentColor: "#9A3412",
  },
  {
    id: "city_plaza",
    label: "City Street",
    swLabel: "Mtaa wa Jiji",
    description: "Clean modern boulevard, glass storefronts, benches & trees.",
    skyTop: "#0284C7",
    skyBottom: "#BAE6FD",
    groundColor: "#64748B",
    accentColor: "#0F766E",
  },
];

export const CARTOON_STYLE_MAP: Record<CartoonStyleId, CartoonStyleMeta> = CARTOON_STYLES.reduce(
  (acc, s) => {
    acc[s.id] = s;
    return acc;
  },
  {} as Record<CartoonStyleId, CartoonStyleMeta>
);

export const CARTOON_STARTERS_EN = [
  "Banana tries to win a dance battle but slips on his own peel while everyone bursts out laughing!",
  "Watermelon loses his sunglasses at the beach and everyone checks the funniest hiding spots.",
  "The fruits throw a surprise birthday party for Mango and try to hide a giant cake.",
  "Pineapple challenges Apple to a silly tongue-twister contest in the middle of the market.",
];

export const CARTOON_STARTERS_SW = [
  "Ndizi anajaribu kushinda mashindano ya kucheza lakini anateleza kwenye ganda lake na wote wanacheka sana!",
  "Tikiti amepoteza miwani yake ufukweni na marafiki zake wanaitafuta sehemu za kuchekesha.",
  "Matunda yanamfanyia Embe sherehe ya siri ya kuzaliwa na kujaribu kuficha keki kubwa.",
  "Nanasi na Tofaa wanashindana kuimba na kucheza mbele ya soko zima!",
];

export interface CartoonDialogueLine {
  id: string;
  speakerId: FruitId | "narrator";
  text: string;
  emotion: CartoonEmotion;
  action: CartoonAction;
  otherAction: ReactionAction;
  durationSeconds: number;
  audioDataUrl?: string;
  audioDuration?: number;
  /** Compact 0..1 amplitude envelope sampled at ~20Hz for live lip-sync mouth movement */
  lipSyncEnvelope?: number[];
}

export interface CartoonScene {
  id: string;
  number: number;
  heading: string;
  actionSummary: string;
  lines: CartoonDialogueLine[];
}

export interface CartoonProject {
  id: string;
  createdAt: number;
  updatedAt: number;
  title: string;
  tagline: string;
  language: StoryLanguage;
  styleId: CartoonStyleId;
  cast: FruitId[];
  promptUsed: string;
  scenes: CartoonScene[];
  videos?: SavedVideo[];
}

export const ACTION_LABELS: Record<CartoonAction, string> = {
  talk: "Talk",
  walk: "Walk",
  run: "Run",
  dance: "Dance",
  laugh: "Laugh",
  jump: "Jump",
  wave: "Wave",
  celebrate: "Celebrate",
};

export const CAMERA_MODE_LABELS: Record<CartoonCameraMode, string> = {
  auto: "Auto Director",
  wide: "Wide Shot",
  medium: "Medium",
  twoshot: "Two-Shot",
  closeup: "Close-Up",
  tracking: "Tracking",
  low: "Hero Angle",
};

export const EMOTION_LABELS: Record<CartoonEmotion, string> = {
  happy: "Happy",
  laugh: "Laughing",
  excited: "Excited",
  surprised: "Surprised",
  cheeky: "Cheeky",
  shy: "Shy",
};
