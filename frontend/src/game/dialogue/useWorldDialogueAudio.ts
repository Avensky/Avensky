import { useEffect, useRef, useState } from "react";
import { peekVehicleAudio, unlockVehicleAudio } from "../../audio/sharedAudio";

const decoded = new Map<string, Promise<AudioBuffer | null>>();
function take(context: AudioContext, url: string) {
  let result = decoded.get(url);
  if (!result) {
    result = fetch(url).then(response => response.ok ? response.arrayBuffer() : Promise.reject())
      .then(bytes => context.decodeAudioData(bytes)).catch(() => { decoded.delete(url); return null; });
    decoded.set(url, result);
  }
  return result;
}

/** Recorded NPC speech uses the existing audio context and never delays a job. */
export function useWorldDialogueAudio(enabled: boolean, line: { id: string; url?: string; expiresAt: number } | null) {
  const [ready, setReady] = useState<AudioContext | null>(null);
  const playing = useRef<(() => void) | null>(null);
  const played = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let context: AudioContext | undefined;
    const update = () => setReady(context?.state === "running" ? context : null);
    const watch = (next: AudioContext | undefined) => {
      context?.removeEventListener("statechange", update);
      context = next; context?.addEventListener("statechange", update); update();
    };
    const unlock = (event: Event) => { if (event.isTrusted && !document.hidden) watch(unlockVehicleAudio()?.context); };
    watch(peekVehicleAudio()?.context);
    for (const event of ["pointerdown", "pointerup", "click", "keydown"]) window.addEventListener(event, unlock, true);
    return () => {
      context?.removeEventListener("statechange", update);
      for (const event of ["pointerdown", "pointerup", "click", "keydown"]) window.removeEventListener(event, unlock, true);
    };
  }, [enabled]);
  const id = line?.id, url = line?.url, expiresAt = line?.expiresAt;
  useEffect(() => {
    playing.current?.();
    if (!enabled || !id || !url || !ready || document.hidden || played.current === id) return;
    let cancelled = false;
    void take(ready, url).then(buffer => {
      if (!buffer || cancelled || document.hidden || ready.state !== "running" || performance.now() >= (expiresAt ?? 0)) return;
      const source = ready.createBufferSource(), gain = ready.createGain();
      source.buffer = buffer; gain.gain.value = .8;
      source.connect(gain).connect(ready.destination);
      let stopped = false;
      const stop = () => {
        if (stopped) return; stopped = true;
        source.onended = null; source.stop(); source.disconnect(); gain.disconnect();
        if (playing.current === stop) playing.current = null;
      };
      source.onended = stop; playing.current = stop; played.current = id; source.start();
    });
    const visibility = () => { if (document.hidden) { cancelled = true; playing.current?.(); } };
    document.addEventListener("visibilitychange", visibility);
    return () => { cancelled = true; playing.current?.(); document.removeEventListener("visibilitychange", visibility); };
  }, [enabled, id, url, expiresAt, ready]);
  return Boolean(enabled && id && url && !ready);
}
