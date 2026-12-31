import {unlockVehicleAudio,peekVehicleAudio} from '../../audio/sharedAudio.ts';
import {loadEngineStart, playEngineStart} from '../../audio/engineStartAudio.ts';

/** One starter on the vehicle bus, even if two ignition controls are mounted.
 * The relay remains available while the optional recording is loading. */
export function createStarterRelayAudio(
  contextFactory?: () => AudioContext | null,
  schedule = (callback: () => void, delay: number) =>
    window.setInterval(callback, delay),
  cancel = (timer: number) => window.clearInterval(timer),
  load = loadEngineStart,
) {
  let context: AudioContext | null = null;
  let timer: number | null = null;
  const owners = new Set<symbol>();
  const voices = new Set<OscillatorNode>();
  let recording: AudioBuffer | undefined;
  let loading = false;
  let stopSample: (() => void) | undefined;
  let settling: symbol | undefined;
  let level = 1;
  const output = (active: AudioContext) => {
    const shared = peekVehicleAudio();
    return !contextFactory && shared?.context === active ? shared.output : active.destination;
  };
  const click = () => {
    if (!context || context.state !== "running") return;
    const now = context.currentTime;
    const voice = context.createOscillator(),
      gain = context.createGain();
    voice.type = "square";
    voice.frequency.setValueAtTime(820, now);
    voice.frequency.exponentialRampToValueAtTime(110, now + 0.018);
    gain.gain.setValueAtTime(0.035 * level, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
    voice.connect(gain).connect(output(context));
    voices.add(voice);
    voice.onended = () => {
      voices.delete(voice);
      voice.disconnect();
      gain.disconnect();
    };
    voice.start(now);
    voice.stop(now + 0.026);
  };
  const stop = () => {
    stopSample?.();
    stopSample = undefined;
    settling = undefined;
    if (timer !== null) cancel(timer);
    timer = null;
    for (const voice of voices) voice.stop();
    voices.clear();
  };
  return {
    // Called only from a deliberate gesture; the browser owns audio consent.
    unlock() {
      try {
        if (context?.state === "closed") {
          stop();
          owners.clear();
          context = null;
          recording = undefined;
          loading = false;
        }
        context ??= contextFactory ? contextFactory() : unlockVehicleAudio()?.context??null;
        if (context?.state === "suspended")
          void context.resume().catch(() => {});
        if (context?.decodeAudioData && !recording && !loading) {
          const target = context;
          loading = true;
          // Decode completion only warms the cache. It must never replay an
          // aborted start or restart the crank midway through a pull.
          void load(target).then(clip => {
            if (context === target) recording = clip;
          }).catch(() => {}).finally(() => {
            if (context === target) loading = false;
          });
        }
      } catch {
        /* Audio-less browsers still operate the key normally. */
      }
    },
    setCranking(owner: symbol, confirmed: boolean, running = false, volume = 1) {
      const audible = volume > 0 && context?.state === "running";
      if (!confirmed || running || !audible) {
        if (settling === owner && (!running || !audible)) stop();
        if (!owners.delete(owner) || owners.size) return;
        stop();
        if (running && audible && recording && context) {
          settling = owner;
          stopSample = playEngineStart(context, output(context), recording, "catch", volume);
        }
        return;
      }
      if (!context) return;
      level = volume;
      owners.add(owner);
      if (settling) stop();
      if (stopSample || timer !== null) return;
      if (recording) {
        stopSample = playEngineStart(context, output(context), recording, "crank", volume);
      } else {
        click();
        timer = schedule(click, 115);
      }
    },
    dispose() {
      owners.clear();
      stop();
      recording = undefined;
      loading = false;
      if(contextFactory)void context?.close().catch(() => {});
      context = null;
    },
  };
}

export const starterRelayAudio = createStarterRelayAudio();
if (import.meta.hot) import.meta.hot.dispose(() => starterRelayAudio.dispose());
