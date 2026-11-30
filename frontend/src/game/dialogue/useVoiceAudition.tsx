import { useCallback, useEffect, useRef, useState } from "react";
import type { MenuRow } from "../../components/menus/TabbedMenu";
import { localEnglishVoices, startVoiceAudition, voiceAuditionSamples } from "./voiceAudition";

function AuditionStatus({ message, stop }: { message: string; stop: () => void }) {
  useEffect(() => stop, [stop]);
  return <p className="sr-only" role="status">{message}</p>;
}

export function useVoiceAudition() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceId, setVoiceId] = useState<string>();
  const [sampleIndex, setSampleIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState("");
  const cancel = useRef<(() => void) | null>(null);

  const stop = useCallback(() => {
    cancel.current?.();
    cancel.current = null;
    setPlaying(false);
    setMessage("");
  }, []);

  const engine = typeof window.SpeechSynthesisUtterance === "function" ? window.speechSynthesis : undefined;
  useEffect(() => {
    if (!engine) return;
    const refresh = () => setVoices(localEnglishVoices(engine));
    const onVisibilityChange = () => {
      if (document.hidden) stop();
      else refresh();
    };
    refresh();
    engine.addEventListener("voiceschanged", refresh);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      engine.removeEventListener("voiceschanged", refresh);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [engine, stop]);

  const voice = voices.find((item) => item.voiceURI === voiceId) ?? voices.find((item) => item.default) ?? voices[0];
  const sample = voiceAuditionSamples[sampleIndex];

  function play() {
    if (playing) {
      stop();
      return;
    }
    if (!engine || !voice || !sample || document.hidden) return;

    setMessage("");
    setPlaying(true);
    const utterance = new SpeechSynthesisUtterance(sample.text);
    cancel.current = startVoiceAudition(engine, utterance, voice, (played) => {
      cancel.current = null;
      setPlaying(false);
      if (!played) setMessage("The device could not play this voice.");
    });
    if (!cancel.current) {
      setPlaying(false);
      setMessage("Device speech is busy. Try again in a moment.");
    }
  }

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
      action: play,
    },
  ];

  return { rows, status: <AuditionStatus message={message || (playing ? "Playing voice preview." : "")} stop={stop} /> };
}
