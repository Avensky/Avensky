import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { DialogueSnapshot } from "../../../../packages/dialogue-catalog/director.mjs";
import { peekVehicleAudio, unlockVehicleAudio } from "../../audio/sharedAudio";
import type { CharacterVoiceId } from "./characterVoices";
import { garageIdleVoiceSamples, recordedVoiceUrl } from "./voiceAudition";
import { characterSpeech } from "./characterSpeech";

function loadTakes(voice: CharacterVoiceId) {
  const cache = new Map<string, Promise<AudioBuffer | null>>();
  return (context: AudioContext, entryId: string) => {
    const url = recordedVoiceUrl(voice, entryId);
    if (!url) return Promise.resolve(null);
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
  };
}

export function useGarageDialogueAudio(enabled: boolean, ambient: boolean, scene: string | null, voice: CharacterVoiceId, line: DialogueSnapshot | null) {
  const clip = useMemo(() => loadTakes(voice), [voice]);
  const [readyContext, setReadyContext] = useState<AudioContext | null>(null);
  const playing = useRef<{ stop: () => void; idle: boolean } | null>(null);
  const played = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let observed: AudioContext | undefined;
    const update = () => setReadyContext(observed?.state === "running" ? observed : null);
    function watch(context: AudioContext | undefined) {
      if (observed !== context) {
        observed?.removeEventListener("statechange", update);
        observed = context;
        observed?.addEventListener("statechange", update);
      }
      update();
    }
    const unlock = (event: Event) => {
      if (event.isTrusted && !document.hidden) watch(unlockVehicleAudio()?.context);
    };
    watch(peekVehicleAudio()?.context);
    const events = ["pointerdown", "pointerup", "click", "keydown"] as const;
    for (const event of events) window.addEventListener(event, unlock, true);
    return () => {
      observed?.removeEventListener("statechange", update);
      for (const event of events) window.removeEventListener(event, unlock, true);
    };
  }, [enabled]);

  useLayoutEffect(() => {
    const stop = () => { playing.current?.stop(); };
    const visibility = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      stop();
    };
  }, [enabled, scene, voice, readyContext]);

  useEffect(() => {
    if (!enabled || !scene || !readyContext) return;
    for (const entryId of ["garage.enter.001", ...garageIdleVoiceSamples.map(sample => sample.entryId)]) {
      void clip(readyContext, entryId);
    }
  }, [enabled, scene, voice, readyContext, clip]);

  useEffect(() => {
    if (!ambient && playing.current?.idle) playing.current.stop();
  }, [ambient]);

  const url = line ? recordedVoiceUrl(voice, line.entryId) : undefined;
  const cue = line ? JSON.stringify([scene, line.speakerId, line.entryId, line.expiresAt]) : null;
  useEffect(() => {
    if (!enabled || !scene || !line) return;
    if (played.current === cue) return;
    playing.current?.stop();
    if (!url || !readyContext || document.hidden) return;

    let cancelled = false;
    let source: AudioBufferSourceNode | null = null, gain: GainNode | null = null;
    const stop = () => {
      if (cancelled) return;
      cancelled = true;
      if (source) { source.onended = null; source.stop(); source.disconnect(); }
      gain?.disconnect();
      lease?.release();
      if (playing.current?.stop === stop) playing.current = null;
    };
    const lease = characterSpeech.reserve("hero", `hero:${cue}`, stop);
    if (!lease) return;
    playing.current = { stop, idle: line.triggerId.startsWith("idle.") };
    void clip(readyContext, line.entryId).then(buffer => {
      if (!buffer || cancelled || !lease.current() || document.hidden || readyContext.state !== "running" ||
          performance.now() >= line.expiresAt) { stop(); return; }
      source = readyContext.createBufferSource();
      gain = readyContext.createGain();
      source.buffer = buffer;
      gain.gain.value = .8;
      source.connect(gain).connect(readyContext.destination);
      const release = () => {
        cancelled = true;
        source?.disconnect();
        gain?.disconnect();
        lease.release();
        if (playing.current?.stop === stop) playing.current = null;
      };
      source.onended = release;
      source.start();
      played.current = cue;
    }).catch(stop);
    // An expired caption cancels pending decoding, but lets a take already
    // playing finish. A new line, route exit, mute, or hidden tab stops it.
    return () => { if (!source) stop(); };
  }, [enabled, scene, line, cue, url, readyContext, clip]);

  const audioLocked = Boolean(enabled && scene && !readyContext && typeof window !== "undefined" && window.AudioContext);
  return { audioLocked, waitingForAudio: audioLocked && Boolean(url) };
}
