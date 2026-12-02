import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { smoothAudioParam, unlockVehicleAudio } from "../../audio/sharedAudio";
import { useVehicleAudioSettings } from "../../audio/vehicleAudioSettings";
import { useGameStore } from "../../store/presentation/gameStore";

const clips = ["step-left", "step-right", "door", "belt", "engine-idle", "engine-pull", "harbor"] as const;
type Clip = typeof clips[number];
type Voice = { source: AudioBufferSourceNode; gain: GainNode; stopAt?: number };

const base = (import.meta.env.VITE_GARAGE_DEPARTURE_AUDIO_BASE as string | undefined)
  || (import.meta.env.DEV ? "/local-garage-audio" : "");
function clipUrl(clip: Clip) {
  if (stagingAssetsEnabled) {
    // The installed gateway serves these bytes under its existing binary asset type.
    const path = `/models/garage-departure/${clip}.bin`;
    return assetAvailable(path) ? assetUrl(path) : undefined;
  }
  return base ? `${base.replace(/\/$/, "")}/${clip}.mp3` : undefined;
}
const buffers = new Map<Clip, Promise<AudioBuffer | null>>();

function load(clip: Clip, context: AudioContext) {
  let pending = buffers.get(clip);
  if (!pending) {
    const url = clipUrl(clip);
    if (!url) return Promise.resolve(null);
    pending = fetch(url)
      .then(response => {
        if (!response.ok) throw Error("Garage audio unavailable");
        return response.arrayBuffer();
      })
      .then(data => context.decodeAudioData(data))
      .catch(() => { buffers.delete(clip); return null; });
    buffers.set(clip, pending);
  }
  return pending;
}

export function startGarageDepartureAudio(signal: AbortSignal) {
  if ((!base && !stagingAssetsEnabled) || !useVehicleAudioSettings.getState().enabled || !useGameStore.getState().sound) return;
  const runtime = unlockVehicleAudio();
  if (!runtime) return;
  const { context, output } = runtime;
  const ready = new Map<Clip, AudioBuffer>();
  const voices = new Set<Voice>();
  let buckled = false;
  let idle: Voice | undefined;
  let harbor: Voice | undefined;
  let moved = false;
  let pull: Voice | undefined;
  let shutter = false;
  let outside = false;

  const play = (clip: Clip, level: number, loop = false, fade = 0) => {
    const buffer = ready.get(clip);
    if (signal.aborted || context.state !== "running" || document.hidden || !buffer ||
        !useGameStore.getState().sound || !useVehicleAudioSettings.getState().enabled) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = loop;
    gain.gain.value = fade ? 0 : level;
    source.connect(gain).connect(output);
    const voice = { source, gain };
    voices.add(voice);
    source.onended = () => {
      voices.delete(voice);
      source.disconnect();
      gain.disconnect();
    };
    source.start();
    if (fade) gain.gain.linearRampToValueAtTime(level, context.currentTime + fade);
    return voice;
  };

  const layers = () => {
    if (buckled && !outside && !idle) idle = play("engine-idle", pull ? .24 : .68, true, .25);
    if (shutter && !harbor) harbor = play("harbor", .42, true, 1.3);
  };
  for (const clip of clips) {
    void load(clip, context).then(buffer => {
      if (buffer && !signal.aborted) { ready.set(clip, buffer); layers(); }
    });
  }

  const fadeOut = (voice: Voice, duration: number) => {
    const { source, gain } = voice;
    const now = context.currentTime;
    const stopAt = context.state === "running" ? now + duration : now;
    if (voice.stopAt !== undefined && voice.stopAt <= stopAt) return;
    voice.stopAt = stopAt;
    smoothAudioParam(gain.gain, 0, now, duration / 4);
    source.stop(stopAt);
  };
  const stop = () => {
    removeSoundListener();
    for (const voice of voices) fadeOut(voice, .3);
  };
  const removeSoundListener = useGameStore.subscribe((state, previous) => {
    if (!state.sound && previous.sound) {
      for (const voice of voices) fadeOut(voice, .06);
      idle = undefined;
      harbor = undefined;
    } else if (state.sound && !previous.sound) {
      layers();
    }
  });
  signal.addEventListener("abort", stop, { once: true });

  return {
    footstep(side: number) { play(side === 0 ? "step-left" : "step-right", .52); },
    door() { play("door", .72); },
    buckle() {
      play("belt", .64);
      buckled = true;
      layers();
    },
    move(speed: number, opening: boolean) {
      if (!moved && Math.abs(speed) > .45) {
        moved = true;
        pull = play("engine-pull", .88);
        if (idle && pull) smoothAudioParam(idle.gain.gain, .24, context.currentTime, .18);
        if (pull) pull.source.addEventListener("ended", () => {
          pull = undefined;
          if (idle && !outside && !signal.aborted) smoothAudioParam(idle.gain.gain, .68, context.currentTime, .18);
        }, { once: true });
      }
      if (opening && !shutter) { shutter = true; layers(); }
    },
    apron() {
      outside = true;
      for (const voice of voices) {
        if (voice !== harbor) fadeOut(voice, .65);
      }
    },
  };
}
