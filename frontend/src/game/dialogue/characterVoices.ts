import type { PointBuild } from "../../../../packages/dialogue-catalog/progression.mjs";
import type { CharacterPersonality } from "../characters/characterPersonality";

export const CHARACTER_VOICES = [
  { id: "grounded", label: "Grounded", pitchLabel: "Low", delivery: "Steady", pitch: 0.76, rate: 0.91 },
  { id: "dry", label: "Dry", pitchLabel: "Low", delivery: "Measured", pitch: 0.84, rate: 0.98 },
  { id: "warm", label: "Warm", pitchLabel: "Mid", delivery: "Relaxed", pitch: 1, rate: 0.93 },
  { id: "clear", label: "Clear", pitchLabel: "Mid", delivery: "Direct", pitch: 1.05, rate: 1.03 },
  { id: "bright", label: "Bright", pitchLabel: "High", delivery: "Lively", pitch: 1.24, rate: 1.03 },
  { id: "quick", label: "Quick", pitchLabel: "High", delivery: "Fast", pitch: 1.16, rate: 1.12 },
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
