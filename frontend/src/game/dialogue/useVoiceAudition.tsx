import { useEffect, useState } from "react";
import type { MenuRow } from "../../components/menus/TabbedMenu";
import type { CharacterBody } from "../characters/characterStyles";
import { ROOK_ID } from "../characters/characterCatalog";
import { selectEquippedCharacter, useSocialStore } from "../../store/social/socialStore";
import { VOICE_PACES, nextVoicePace, voicesForBody, type VoicePace } from "./characterVoices";
import { garageIdleVoiceSamples, voiceAuditionSamples, voiceAuditionUrl, workshopVoiceSamples } from "./voiceAudition";
import { useRecordedVoice } from "./useRecordedVoice";

const samples = [...voiceAuditionSamples, ...garageIdleVoiceSamples, ...workshopVoiceSamples];

function AuditionStatus({ message, stop }: { message: string; stop: () => void }) {
  useEffect(() => stop, [stop]);
  return <p className="sr-only" role="status">{message}</p>;
}

export function useVoiceAudition() {
  const character = useSocialStore(selectEquippedCharacter);
  const [auditionBody, setAuditionBody] = useState<CharacterBody>();
  const body = auditionBody ?? (character?.id === ROOK_ID ? "male" : "female");
  const [voiceIndex, setVoiceIndex] = useState(0);
  const [pace, setPace] = useState<VoicePace>("natural");
  const [sampleIndex, setSampleIndex] = useState(0);
  const { playing, message, stop, toggle } = useRecordedVoice();

  const voices = voicesForBody(body);
  const voice = voices[voiceIndex];
  const pacing = VOICE_PACES.find(option => option.id === pace) ?? VOICE_PACES[0];
  const sample = samples[sampleIndex];
  const url = voiceAuditionUrl(voice.id, sample);

  const rows: MenuRow[] = [
    {
      id: "dialogue-voice-category",
      label: "Voice category",
      value: body === "male" ? "Male" : "Female",
      adjustable: true,
      action: () => {
        stop();
        setAuditionBody(body === "male" ? "female" : "male");
        setVoiceIndex(0);
      },
    },
    {
      id: "dialogue-voice",
      label: "Audition voice",
      description: "Compare the voices available in character creation.",
      value: voice.label,
      adjustable: true,
      action: (direction) => {
        stop();
        const count = voices.length;
        setVoiceIndex((index) => (index + direction + count) % count);
      },
    },
    {
      id: "dialogue-sample",
      label: "Audition line",
      description: sample?.text,
      value: sample?.label,
      disabled: samples.length < 2,
      adjustable: true,
      action: (direction) => {
        stop();
        const count = samples.length;
        setSampleIndex((index) => (index + direction + count) % count);
      },
    },
    {
      id: "dialogue-voice-pace",
      label: "Audition pace",
      value: pacing.label,
      adjustable: true,
      action: (direction) => { stop(); setPace(current => nextVoicePace(current, direction)); },
    },
    {
      id: "dialogue-play-sample",
      label: playing ? "Stop voice preview" : "Play voice preview",
      description: message || (url ? undefined : "Preview unavailable for this line."),
      disabled: !playing && !url,
      action: () => toggle(url, pacing.rate),
    },
  ];

  return { rows, status: <AuditionStatus message={message || (playing ? "Playing voice preview." : "")} stop={stop} /> };
}
