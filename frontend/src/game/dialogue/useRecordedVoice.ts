import { useCallback, useEffect, useRef, useState } from "react";
import { characterSpeech } from "./characterSpeech";

export function useRecordedVoice() {
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState("");
  const active = useRef<HTMLAudioElement | null>(null);
  const lease = useRef<ReturnType<typeof characterSpeech.reserve>>(null);

  const release = useCallback(() => {
    lease.current?.release();
    lease.current = null;
    const audio = active.current;
    if (!audio) return;
    active.current = null;
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }, []);

  const stop = useCallback(() => {
    release();
    setPlaying(false);
    setMessage("");
  }, [release]);

  useEffect(() => {
    const onVisibilityChange = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      release();
    };
  }, [release, stop]);

  function toggle(url: string | undefined, rate = 1) {
    if (active.current) {
      stop();
      return;
    }
    if (!url || document.hidden) return;

    lease.current = characterSpeech.reserve("audition", `audition:${url}`, stop);
    if (!lease.current) return;
    const audio = new Audio(url);
    audio.preservesPitch = true;
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
    active.current = audio;
    const finish = (error = "") => {
      if (active.current !== audio) return;
      release();
      setPlaying(false);
      setMessage(error);
    };
    const fail = () => finish("Could not play this voice preview. Try again.");
    audio.onended = () => finish();
    audio.onerror = fail;
    setMessage("");
    setPlaying(true);
    void audio.play().catch(fail);
  }

  return { playing, message, stop, toggle };
}
