import type { CharacterVoiceId } from "./characterVoices";
import catalog from "../../../../packages/dialogue-catalog/catalog.v1.json";

type VoiceSample = { entryId: string; label: string; text: string };
function resolveSamples(samples: { entryId: string; label: string }[]): VoiceSample[] {
  return samples.flatMap(({ entryId, label }) => {
    const entry = catalog.entries.find(candidate => candidate.id === entryId);
    const line = entry?.lines[0];
    return line ? [{ entryId, label, text: line.text }] : [];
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
  { entryId: "idle.story.hum", label: "Idle · Humming" },
  { entryId: "idle.story.brother", label: "Family · Big brother" },
  { entryId: "idle.story.recipe", label: "Family · Mom’s recipe" },
  { entryId: "garage.origin.shop", label: "Arrival · The shop address" },
  { entryId: "idle.story.luma", label: "Harbor radio · Luma Vex" },
  { entryId: "wardrobe.hair.work", label: "Wardrobe · Ready for the shop" },
  { entryId: "garage.edit.light", label: "Editor · Garage lights" },
]);

export function characterAuditionSamples(voice: CharacterVoiceId) {
  return [...voiceAuditionSamples, ...storySamples.filter(sample => recordedVoiceUrl(voice, sample.entryId))];
}

declare const __GARAGE_STORY_TAKES__: Record<string, string>;
const storyTakes = typeof __GARAGE_STORY_TAKES__ === "undefined" ? {} : __GARAGE_STORY_TAKES__;
const takes = import.meta.glob<string>("./takes/*.mp3", { eager: true, query: "?url", import: "default" });

export function recordedVoiceUrl(voice: CharacterVoiceId, entryId: string) {
  const name = `${voice}-${entryId}.mp3`;
  return storyTakes[name] ?? takes[`./takes/${name}`];
}

export function voiceAuditionUrl(voice: CharacterVoiceId, sample: VoiceSample | undefined) {
  return sample ? recordedVoiceUrl(voice, sample.entryId) : undefined;
}
