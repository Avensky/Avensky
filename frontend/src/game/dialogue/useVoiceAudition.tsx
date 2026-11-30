import { useEffect, useState } from "react";
import type { MenuRow } from "../../components/menus/TabbedMenu";
import { voiceAuditionSamples } from "./voiceAudition";
import { useDeviceSpeech } from "./useDeviceSpeech";

function AuditionStatus({ message, stop }: { message: string; stop: () => void }) {
  useEffect(() => stop, [stop]);
  return <p className="sr-only" role="status">{message}</p>;
}

export function useVoiceAudition() {
  const [voiceId, setVoiceId] = useState<string>();
  const [sampleIndex, setSampleIndex] = useState(0);
  const { voices, playing, message, stop, toggle } = useDeviceSpeech();

  const voice = voices.find((item) => item.voiceURI === voiceId) ?? voices.find((item) => item.default) ?? voices[0];
  const sample = voiceAuditionSamples[sampleIndex];

  const rows: MenuRow[] = [
    {
      id: "dialogue-voice",
      label: "Audition voice",
      description: "Compare English voices installed on this device.",
      value: voice?.name ?? "Unavailable",
      disabled: voices.length < 2,
      adjustable: true,
      action: (direction) => {
        stop();
        const index = voices.indexOf(voice);
        setVoiceId(voices[(index + direction + voices.length) % voices.length].voiceURI);
      },
    },
    {
      id: "dialogue-sample",
      label: "Audition line",
      description: sample?.text,
      value: sample?.label,
      disabled: voiceAuditionSamples.length < 2,
      adjustable: true,
      action: (direction) => {
        stop();
        const count = voiceAuditionSamples.length;
        setSampleIndex((index) => (index + direction + count) % count);
      },
    },
    {
      id: "dialogue-play-sample",
      label: playing ? "Stop voice preview" : "Play voice preview",
      description: message || (voice ? undefined : "An English device voice is required."),
      disabled: !playing && (!voice || !sample),
      action: () => { if (voice && sample) toggle(sample.text, voice); else stop(); },
    },
  ];

  return { rows, status: <AuditionStatus message={message || (playing ? "Playing voice preview." : "")} stop={stop} /> };
}
