import type { CharacterVoiceId } from "./characterVoices";
import { isSocialIntent, socialReading, languageLabel, nativeLanguage, type SpeechLanguage, type SocialIntent } from "./socialSpeech";
import catalog from "../../../../packages/dialogue-catalog/catalog.v1.json";

type VoiceSample = { entryId: string; label: string; text: string; language?: SpeechLanguage; intent?: SocialIntent };
function resolveSamples(samples: { entryId: string; label: string }[]): VoiceSample[] {
  return samples.flatMap(({ entryId, label }) => {
    const entry = catalog.entries.find(candidate => candidate.id === entryId);
    const line = entry?.lines[0];
    return line ? [{ entryId, label, text: line.subtitle }] : [];
  });
}

export const voiceAuditionSamples = resolveSamples([
  { entryId: "garage.enter.001", label: "Garage greeting" },
  { entryId: "wardrobe.item.002", label: "Wardrobe reaction" },
  { entryId: "vehicle.select.003", label: "Vehicle reaction" },
  { entryId: "garage.poke.001", label: "Playful reaction" },
]);

export const garageIdleVoiceSamples = resolveSamples([
  { entryId: "idle.solo.001", label: "Idle · Thinking aloud" },
  { entryId: "idle.solo.003", label: "Idle · Quiet garage" },
  { entryId: "idle.solo.004", label: "Idle · Go for a drive" },
]);

export const workshopVoiceSamples = resolveSamples([
  { entryId: "garage.hero.001", label: "Workshop greeting" },
]);

const storySamples = resolveSamples([
  { entryId: "garage.origin.song", label: "Garage song · Tide Rolls In" },
  { entryId: "idle.story.brother", label: "Family · Big brother" },
  { entryId: "idle.story.recipe", label: "Family · Mom’s recipe" },
  { entryId: "idle.story.luma", label: "Harbor radio · Luma Vex" },
  { entryId: "wardrobe.hair.work", label: "Wardrobe · Ready for the shop" },
  { entryId: "garage.edit.light", label: "Editor · Garage lights" },
  { entryId: "idle.story.socket_joke", label: "Banter · Missing socket" },
  { entryId: "vehicle.select.inspection", label: "Banter · Parking" },
]);

const socials = catalog.commands.flatMap(command => {
  if (!isSocialIntent(command.intent)) return [];
  const line = catalog.entries.find(entry => entry.id === command.triggerId + ".001")?.lines[0];
  return line ? [{ intent: command.intent, entryId: command.triggerId + ".001", label: command.label, text: line.subtitle }] : [];
});

export function socialLine(intent: SocialIntent) { return socials.find(line => line.intent === intent)!; }

export function conversationSamples(voice: CharacterVoiceId, language: SpeechLanguage): VoiceSample[] {
  return socials.map(sample => ({ ...sample, language, text: socialReading(voice, language, sample.intent, sample.text), label: sample.label + " · " + languageLabel[language] }))
    .filter(sample => socialVoiceUrl(voice, language, sample.intent));
}

export type AuditionMode = "garage" | SpeechLanguage;
export function auditionModes(voice: CharacterVoiceId): AuditionMode[] {
  const native = nativeLanguage(voice);
  return native === "en" ? ["garage", "en"] : ["garage", native, "en"];
}
export const auditionModeLabel = (mode: AuditionMode) => mode === "garage" ? "Garage" : languageLabel[mode];

export function characterAuditionSamples(voice: CharacterVoiceId, mode: AuditionMode = "garage") {
  if (mode !== "garage") return conversationSamples(voice, mode);
  return [...voiceAuditionSamples, ...storySamples.filter(sample => recordedVoiceUrl(voice, sample.entryId))];
}

declare const __GARAGE_STORY_TAKES__: Record<string, string>;
const storyTakes = typeof __GARAGE_STORY_TAKES__ === "undefined" ? {} : __GARAGE_STORY_TAKES__;
const takes = import.meta.glob<string>("./takes/*.mp3", { eager: true, query: "?url", import: "default" });

export function recordedVoiceUrl(voice: CharacterVoiceId, entryId: string) {
  if (entryId === "garage.origin.song" || entryId === "idle.story.song") return storyTakes[`song-${voice}-tide.mp3`];
  const name = `${voice}-${entryId}.mp3`;
  const family = entryId === "idle.story.hum" || entryId === "garage.origin.shop"
    ? storyTakes["family-" + name] : undefined;
  return family ?? storyTakes[name] ?? storyTakes[`banter-${nativeLanguage(voice)}-${name}`] ?? takes[`./takes/${name}`];
}

export function inezVoiceUrl(language: "en" | "es", lineId: string): string | undefined {
  return storyTakes[`inez-${language}.${lineId}.mp3`];
}

export function socialVoiceUrl(voice: CharacterVoiceId, language: SpeechLanguage, intent: SocialIntent): string | undefined {
  return storyTakes[`social-${voice}-${language}.${intent}.mp3`];
}

export function voiceAuditionUrl(voice: CharacterVoiceId, sample: VoiceSample | undefined) {
  if (sample?.intent && sample.language) return socialVoiceUrl(voice, sample.language, sample.intent);
  return sample ? recordedVoiceUrl(voice, sample.entryId) : undefined;
}

export function sisterMessageUrl(language: SpeechLanguage): string | undefined {
  return storyTakes[`sister-${language}.message.mp3`];
}
