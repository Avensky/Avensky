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

const takes = import.meta.glob<string>("./takes/*.mp3", { eager: true, query: "?url", import: "default" });

export function voiceAuditionUrl(voice: CharacterVoiceId, sample: VoiceSample | undefined) {
  return sample ? takes[`./takes/${voice}-${sample.entryId}.mp3`] : undefined;
}
