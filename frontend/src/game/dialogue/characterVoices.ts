import type { PointBuild } from "../../../../packages/dialogue-catalog/progression.mjs";
import type { CharacterPersonality } from "../characters/characterPersonality";

export const CHARACTER_VOICES = [
  { id: "grounded", label: "Grounded", pitchLabel: "Low", delivery: "Resonant" },
  { id: "dry", label: "Dry", pitchLabel: "Mid", delivery: "Measured" },
  { id: "warm", label: "Warm", pitchLabel: "Mid", delivery: "Smooth" },
  { id: "clear", label: "Clear", pitchLabel: "Mid", delivery: "Conversational" },
  { id: "bright", label: "Bright", pitchLabel: "High", delivery: "Expressive" },
  { id: "quick", label: "Quick", pitchLabel: "High", delivery: "Energetic" },
] as const;

export type CharacterVoiceId = typeof CHARACTER_VOICES[number]["id"];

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

export function suggestCharacterVoice(attitude: CharacterPersonality | undefined, traits: PointBuild["traits"]): CharacterVoiceId {
  const styleVoice = styleVoices[attitude ?? "neutral"];
  const strongest = Math.max(2, ...Object.keys(traitVoices).map((trait) => traits[trait] ?? 0));
  const matches = Object.keys(traitVoices).filter((trait) => strongest >= 3 && traits[trait] === strongest);
  return matches.length === 1 ? traitVoices[matches[0]] : styleVoice;
}
