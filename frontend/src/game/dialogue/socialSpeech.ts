import socialLines from "../../../../packages/dialogue-catalog/social-speech.v1.json";
import { voiceLocale, type CharacterVoiceId } from "./characterVoices";

export type SpeechLanguage = "en" | "es" | "ja";
export type SocialIntent = keyof typeof socialLines.shared;
export const isSocialIntent = (value: unknown): value is SocialIntent =>
  typeof value === "string" && Object.hasOwn(socialLines.shared, value);

export function nativeLanguage(voice: CharacterVoiceId): SpeechLanguage {
  const locale = voiceLocale(voice);
  return locale.startsWith("es") ? "es" : locale === "ja-JP" ? "ja" : "en";
}

export const languageLabel = { en: "English", es: "Spanish", ja: "Japanese" } as const;

export function socialReading(voice: CharacterVoiceId | undefined, language: SpeechLanguage, intent: SocialIntent, english: string) {
  const overrides: Partial<Record<CharacterVoiceId, Partial<Record<SpeechLanguage, Partial<Record<SocialIntent, string>>>>>> = socialLines.readings;
  const specific = voice && overrides[voice]?.[language]?.[intent];
  if (specific) return specific;
  if (language === "en") return voice && socialLines.practice.voices.includes(voice) ? socialLines.practice.en[intent] : english;
  return socialLines.shared[intent][language];
}
