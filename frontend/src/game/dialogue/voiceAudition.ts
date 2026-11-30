import type { CharacterVoiceId } from "./characterVoices";
import catalog from "../../../../packages/dialogue-catalog/catalog.v1.json";

export const voiceAuditionSamples = [
  { entryId: "garage.enter.001", label: "Garage greeting" },
  { entryId: "wardrobe.item.002", label: "Wardrobe reaction" },
  { entryId: "vehicle.select.003", label: "Vehicle reaction" },
  { entryId: "garage.poke.001", label: "Playful reaction" },
].flatMap(({ entryId, label }) => {
  const entry = catalog.entries.find((candidate) => candidate.id === entryId);
  const line = entry?.lines[0];
  return entry && line ? [{ entryId, label, text: line.text }] : [];
});

const takes = import.meta.glob<string>("./takes/*.mp3", { eager: true, query: "?url", import: "default" });

export function voiceAuditionUrl(voice: CharacterVoiceId, sample: typeof voiceAuditionSamples[number] | undefined) {
  return sample ? takes[`./takes/${voice}-${sample.entryId}.mp3`] : undefined;
}
