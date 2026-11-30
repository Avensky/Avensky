import { useEffect, useMemo } from "react";
import type { DialogueSnapshot } from "../../../../packages/dialogue-catalog/director.mjs";
import { peekVehicleAudio, unlockVehicleAudio } from "../../audio/sharedAudio";
import type { CharacterVoiceId } from "./characterVoices";

const takes = import.meta.glob<string>("./takes/*-idle.solo.*.mp3", {
  eager: true, query: "?url", import: "default",
});

function loadTakes(voice: CharacterVoiceId) {
  const cache = new Map<string, Promise<AudioBuffer | null>>();
  function get(context: AudioContext, url: string) {
    const existing = cache.get(url);
    if (existing) return existing;
    const next = fetch(url)
      .then(response => {
        if (!response.ok) throw new Error("Dialogue take unavailable");
        return response.arrayBuffer();
      })
      .then(bytes => context.decodeAudioData(bytes))
      .catch(() => {
        if (cache.get(url) === next) cache.delete(url);
        return null;
      });
    cache.set(url, next);
    return next;
  }
  return {
    get,
    preload(context: AudioContext) {
      for (const [path, url] of Object.entries(takes)) {
        if (path.startsWith(`./takes/${voice}-`)) void get(context, url);
      }
    },
  };
}

export function useGarageIdleAudio(enabled: boolean, inGarage: boolean, voice: CharacterVoiceId, line: DialogueSnapshot | null) {
  const clips = useMemo(() => loadTakes(voice), [voice]);

  useEffect(() => {
    if (!enabled) return;
    const unlock = (event: Event) => {
      if (!event.isTrusted || document.hidden) return;
      const runtime = peekVehicleAudio();
      const context = runtime?.context.state === "running" ? runtime.context : unlockVehicleAudio()?.context;
      if (context && inGarage) clips.preload(context);
    };
    const context = peekVehicleAudio()?.context;
    if (inGarage && context?.state === "running") clips.preload(context);
    const events = ["pointerup", "click", "keydown"] as const;
    for (const event of events) window.addEventListener(event, unlock, true);
    return () => { for (const event of events) window.removeEventListener(event, unlock, true); };
  }, [enabled, inGarage, clips]);

  useEffect(() => {
    if (!enabled || !inGarage || line?.triggerId !== "idle.solo" || document.hidden) return;
    const url = takes[`./takes/${voice}-${line.entryId}.mp3`];
    const context = peekVehicleAudio()?.context;
    if (!url || context?.state !== "running") return;

    let cancelled = false;
    let source: AudioBufferSourceNode | undefined;
    let gain: GainNode | undefined;
    // Voices share browser audio unlock with the garage horn. Their gain is
    // independent of the separate vehicle sound setting.
    void clips.get(context, url).then(buffer => {
      if (!buffer || cancelled || document.hidden || context.state !== "running" ||
          performance.now() + buffer.duration * 1000 > line.expiresAt) return;
      source = context.createBufferSource();
      gain = context.createGain();
      source.buffer = buffer;
      gain.gain.value = .8;
      source.connect(gain).connect(context.destination);
      source.start();
    }).catch(() => {});
    return () => {
      cancelled = true;
      source?.stop();
      source?.disconnect();
      gain?.disconnect();
    };
  }, [enabled, inGarage, voice, line, clips]);
}
