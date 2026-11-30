import { useEffect, useState } from "react";
import type { MenuRow } from "../../components/menus/TabbedMenu";
import { CHARACTER_VOICES } from "./characterVoices";
import { garageIdleVoiceSamples, voiceAuditionSamples, voiceAuditionUrl } from "./voiceAudition";
import { useRecordedVoice } from "./useRecordedVoice";

const samples = [...voiceAuditionSamples, ...garageIdleVoiceSamples];

function AuditionStatus({ message, stop }: { message: string; stop: () => void }) {
  useEffect(() => stop, [stop]);
  return <p className="sr-only" role="status">{message}</p>;
}

export function useVoiceAudition() {
  const [voiceIndex, setVoiceIndex] = useState(0);
  const [sampleIndex, setSampleIndex] = useState(0);
  const { playing, message, stop, toggle } = useRecordedVoice();

  const voice = CHARACTER_VOICES[voiceIndex];
  const sample = samples[sampleIndex];
  const url = voiceAuditionUrl(voice.id, sample);

  const rows: MenuRow[] = [
    {
      id: "dialogue-voice",
      label: "Audition voice",
      description: "Compare the voices available in character creation.",
      value: voice.label,
      adjustable: true,
      action: (direction) => {
        stop();
        const count = CHARACTER_VOICES.length;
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
      id: "dialogue-play-sample",
      label: playing ? "Stop voice preview" : "Play voice preview",
      description: message || (url ? undefined : "Preview unavailable for this line."),
      disabled: !playing && !url,
      action: () => toggle(url),
    },
  ];

  return { rows, status: <AuditionStatus message={message || (playing ? "Playing voice preview." : "")} stop={stop} /> };
}
