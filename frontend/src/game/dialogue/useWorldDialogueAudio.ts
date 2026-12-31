import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { peekVehicleAudio, unlockVehicleAudio } from "../../audio/sharedAudio";
import { useUIStore } from "../../store/menus/uiStore";
import { useGarageParking } from "../preview/garageParkingStore";
import { characterSpeech } from "./characterSpeech";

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
export function useWorldDialogueAudio(enabled: boolean, line: { id: string; url?: string; expiresAt: number } | null, kind: "peer" | "npc" = "npc") {
  const worldVisible = useUIStore(s => s.screen === "sandbox" && !s.overlay && !s.isModeLoading);
  const departing = useGarageParking(s => Boolean(s.departurePhase || s.committingDeparture));
  const audible = enabled && worldVisible && !departing;
  const [ready, setReady] = useState<AudioContext | null>(null);
  const playing = useRef<(() => void) | null>(null);
  const played = useRef<string | null>(null);
  useEffect(() => {
    if (!audible) return;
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
  }, [audible]);
  useLayoutEffect(() => () => { playing.current?.(); }, [audible]);
  const id = line?.id, url = line?.url;
  const deadline = useRef(0);
  const expiresAt = line?.expiresAt ?? 0;
  useLayoutEffect(() => { deadline.current = expiresAt; }, [expiresAt]);
  useEffect(() => {
    playing.current?.();
    if (!audible || !id || !url || !ready || document.hidden || played.current === id) return;
    let cancelled = false;
    let source: AudioBufferSourceNode | null = null, gain: GainNode | null = null;
    const stop = () => {
      if (cancelled) return;
      cancelled = true;
      if (source) { source.onended = null; source.stop(); source.disconnect(); }
      gain?.disconnect(); lease?.release();
      if (playing.current === stop) playing.current = null;
    };
    const lease = characterSpeech.reserve(kind, `${kind}:${id}`, stop);
    if (!lease) return;
    playing.current = stop;
    void take(ready, url).then(buffer => {
      if (!buffer || cancelled || !lease.current() || document.hidden || ready.state !== "running" || performance.now() >= deadline.current) { stop(); return; }
      source = ready.createBufferSource(); gain = ready.createGain();
      source.buffer = buffer; gain.gain.value = .8;
      source.connect(gain).connect(ready.destination);
      source.onended = stop; playing.current = stop; played.current = id; source.start();
    }).catch(stop);
    const visibility = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", visibility);
    return () => { stop(); document.removeEventListener("visibilitychange", visibility); };
  }, [audible, id, url, ready, kind]);
  return Boolean(audible && id && url && !ready);
}
