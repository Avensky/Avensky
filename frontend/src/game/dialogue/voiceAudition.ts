import catalog from "../../../../packages/dialogue-catalog/catalog.v1.json";

export const voiceAuditionSamples = [
  { entryId: "garage.enter.001", label: "Garage greeting" },
  { entryId: "wardrobe.item.002", label: "Wardrobe reaction" },
  { entryId: "vehicle.select.003", label: "Vehicle reaction" },
  { entryId: "garage.poke.001", label: "Playful reaction" },
].flatMap(({ entryId, label }) => {
  const entry = catalog.entries.find((candidate) => candidate.id === entryId);
  const line = entry?.lines[0];
  return entry && line ? [{ label, text: line.text }] : [];
});

export function localEnglishVoices(engine: SpeechSynthesis) {
  return engine.getVoices().filter((voice) => voice.localService && /^en(?:-|$)/i.test(voice.lang));
}

export function startVoiceAudition(
  engine: SpeechSynthesis,
  utterance: SpeechSynthesisUtterance,
  voice: SpeechSynthesisVoice,
  finish: (played: boolean) => void,
) {
  if (!voice.localService || engine.speaking || engine.pending || engine.paused) return null;

  utterance.voice = voice;
  utterance.lang = voice.lang;
  let active = true;
  const end = (played: boolean) => {
    if (!active) return;
    active = false;
    finish(played);
  };
  utterance.onend = () => end(true);
  utterance.onerror = () => end(false);
  try {
    engine.speak(utterance);
  } catch {
    end(false);
  }
  return () => {
    if (!active) return;
    active = false;
    engine.cancel();
  };
}
