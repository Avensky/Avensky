import { useCallback, useEffect, useRef, useState } from "react";
import { localEnglishVoices, startVoiceAudition } from "./voiceAudition";

export function useDeviceSpeech() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState("");
  const cancel = useRef<(() => void) | null>(null);
  const engine = typeof window !== "undefined" && typeof window.SpeechSynthesisUtterance === "function"
    ? window.speechSynthesis : undefined;

  const stop = useCallback(() => {
    cancel.current?.();
    cancel.current = null;
    setPlaying(false);
    setMessage("");
  }, []);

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
      cancel.current?.();
      cancel.current = null;
    };
  }, [engine, stop]);

  function toggle(text: string, voice: SpeechSynthesisVoice, delivery?: { pitch: number; rate: number }) {
    if (cancel.current) {
      stop();
      return;
    }
    if (!engine || document.hidden) return;
    const utterance = new window.SpeechSynthesisUtterance(text);
    if (delivery) {
      utterance.pitch = delivery.pitch;
      utterance.rate = delivery.rate;
    }
    setMessage("");
    setPlaying(true);
    let finished = false;
    const cancelPreview = startVoiceAudition(engine, utterance, voice, (played) => {
      finished = true;
      cancel.current = null;
      setPlaying(false);
      if (!played) setMessage("The device could not play this voice.");
    });
    if (finished) return;
    cancel.current = cancelPreview;
    if (!cancelPreview) {
      setPlaying(false);
      setMessage("Device speech is busy. Try again in a moment.");
    }
  }

  return { voices, playing, message, stop, toggle };
}
