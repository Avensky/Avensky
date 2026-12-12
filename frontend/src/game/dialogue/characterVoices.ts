import type { PointBuild } from "../../../../packages/dialogue-catalog/progression.mjs";
import type { CharacterBody } from "../characters/characterStyles";
import type { CharacterPersonality } from "../characters/characterPersonality";

export const CHARACTER_VOICES = [
  // The selected English male cast goes first in the picker; existing voice IDs
  // and personality defaults remain valid for every saved character.
  { id: "spark", body: "male", label: "Spark", pitchLabel: "Mid", delivery: "Lively · American", selected: true },
  { id: "echo", body: "male", label: "Echo", pitchLabel: "Low", delivery: "Conversational · American", selected: true },
  { id: "fable", body: "male", label: "Fable", pitchLabel: "Mid", delivery: "Expressive · British", selected: true },
  { id: "grounded", body: "male", label: "Grounded", pitchLabel: "Low", delivery: "Resonant" },
  { id: "dry", body: "male", label: "Dry", pitchLabel: "Mid", delivery: "British · Measured" },
  { id: "quick", body: "male", label: "Quick", pitchLabel: "Mid", delivery: "Energetic" },
  { id: "steady", body: "male", label: "Steady", pitchLabel: "Low", delivery: "Collected" },
  { id: "ren", body: "male", label: "Ren · Japanese", locale: "ja-JP", pitchLabel: "Low", delivery: "Warm" },
  { id: "sora", body: "male", label: "Sora · Japanese", locale: "ja-JP", pitchLabel: "Mid", delivery: "Easygoing" },
  { id: "daichi", body: "male", label: "Daichi · Japanese", locale: "ja-JP", pitchLabel: "Low", delivery: "Measured" },
  { id: "mateo", body: "male", label: "Mateo · Spanish (Mexico)", locale: "es-MX", pitchLabel: "Mid", delivery: "Warm" },
  { id: "gael", body: "male", label: "Gael · Spanish (LatAm)", locale: "es-419", pitchLabel: "Low", delivery: "Conversational" },
  { id: "pablo", body: "male", label: "Pablo · Spanish (Spain)", locale: "es-ES", pitchLabel: "Mid", delivery: "Direct" },
  { id: "clear", body: "female", label: "Clear", pitchLabel: "Low", delivery: "Conversational" },
  { id: "bright", body: "female", label: "Bright", pitchLabel: "High", delivery: "Expressive" },
  { id: "velvet", body: "female", label: "Velvet", pitchLabel: "Mid", delivery: "Smooth" },
  { id: "poised", body: "female", label: "Poised", pitchLabel: "High", delivery: "Composed" },
  { id: "hana", body: "female", label: "Hana · Japanese", locale: "ja-JP", pitchLabel: "Mid", delivery: "Gentle" },
  { id: "yui", body: "female", label: "Yui · Japanese", locale: "ja-JP", pitchLabel: "High", delivery: "Playful" },
  { id: "mio", body: "female", label: "Mio · Japanese", locale: "ja-JP", pitchLabel: "Very high", delivery: "Lilting" },
  { id: "luz", body: "female", label: "Luz · Spanish (LatAm)", locale: "es-419", pitchLabel: "Mid", delivery: "Conversational" },
  { id: "alma", body: "female", label: "Alma · Spanish (Argentina)", locale: "es-AR", pitchLabel: "Mid", delivery: "Rioplatense" },
  { id: "irene", body: "female", label: "Irene · Spanish (Spain)", locale: "es-ES", pitchLabel: "Mid", delivery: "Clear" },
  // Preserve the audio and label for previously saved characters.
  { id: "warm", body: null, label: "Warm", pitchLabel: "Mid", delivery: "Smooth" },
] as const;

export type CharacterVoiceId = typeof CHARACTER_VOICES[number]["id"];

export function voiceLocale(id: CharacterVoiceId) {
  const profile = CHARACTER_VOICES.find(voice => voice.id === id);
  return profile && "locale" in profile ? profile.locale : "en";
}

export const VOICE_PACES = [
  { id: "natural", label: "Natural", rate: 1 },
  { id: "relaxed", label: "Relaxed", rate: 0.9 },
  { id: "brisk", label: "Brisk", rate: 1.1 },
] as const;
export type VoicePace = typeof VOICE_PACES[number]["id"];

export function nextVoicePace(pace: VoicePace, direction = 1): VoicePace {
  const index = VOICE_PACES.findIndex(option => option.id === pace);
  return VOICE_PACES[(index + direction + VOICE_PACES.length) % VOICE_PACES.length].id;
}

export function voicesForBody(body: CharacterBody) {
  return CHARACTER_VOICES.filter(voice => voice.body === body);
}

const styleVoices: Record<CharacterPersonality, CharacterVoiceId> = {
  neutral: "clear",
  friendly: "warm",
  playful: "bright",
  shy: "warm",
  tsundere: "dry",
  stoic: "grounded",
  elegant: "clear",
  racer: "quick",
  mechanic: "grounded",
  scientist: "clear",
  explorer: "bright",
  performer: "bright",
};

const traitVoices: Record<string, CharacterVoiceId> = {
  commander: "grounded",
  rebel: "quick",
  socialite: "bright",
  guardian: "warm",
  analyst: "clear",
  joker: "dry",
  lone_wolf: "grounded",
  dreamer: "warm",
};

const alternateVoices: Record<CharacterBody, Partial<Record<CharacterVoiceId, CharacterVoiceId>>> = {
  male: { clear: "steady", bright: "quick", warm: "steady" },
  female: { grounded: "velvet", dry: "clear", quick: "poised", warm: "velvet" },
};

export function suggestCharacterVoice(body: CharacterBody, attitude: CharacterPersonality | undefined, traits: PointBuild["traits"]): CharacterVoiceId {
  const styleVoice = styleVoices[attitude ?? "neutral"];
  const strongest = Math.max(2, ...Object.keys(traitVoices).map((trait) => traits[trait] ?? 0));
  const matches = Object.keys(traitVoices).filter((trait) => strongest >= 3 && traits[trait] === strongest);
  const preferred = matches.length === 1 ? traitVoices[matches[0]] : styleVoice;
  return alternateVoices[body][preferred] ?? preferred;
}

export function equippedCharacterVoice(body: CharacterBody, attitude: CharacterPersonality | undefined, saved?: CharacterVoiceId | null) {
  // The saved voice belongs to this career. Body/style suggest defaults only;
  // changing a model must not silently replace an explicitly equipped voice.
  if (saved && CHARACTER_VOICES.some(voice => voice.id === saved)) return saved;
  return suggestCharacterVoice(body, attitude, {});
}
