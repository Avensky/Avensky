import { smoothAudioParam, type SharedVehicleAudio } from "./sharedAudio.ts";

type Layer = "garage" | "harbor";
type Mix = Record<Layer, number>;
type AmbienceRoute = {
  screen: string;
  loading: boolean;
  holdingGarage: boolean;
  outside: boolean;
  shutterOpen: boolean;
  harborWorld: boolean;
};

export function sceneAmbienceMix(route: AmbienceRoute): Mix {
  if (route.holdingGarage || route.outside || (route.screen === "sandbox" && !route.loading && route.harborWorld)) {
    return { garage: 0, harbor: 1 };
  }
  if (route.loading || route.screen === "sandbox" || route.screen === "world_builder" || route.screen === "loading") {
    return { garage: 0, harbor: 0 };
  }
  return route.shutterOpen ? { garage: .48, harbor: .68 } : { garage: 1, harbor: 0 };
}

/** Build quiet, periodic room tone without a per-frame synth or an external download. */
function tone(context: AudioContext, layer: Layer) {
  const rate = 12000, duration = 12;
  const buffer = context.createBuffer(1, duration * rate, rate);
  const samples = buffer.getChannelData(0);
  let seed = 23, low = 0, mid = 0;
  const tau = 2 * Math.PI;
  const advanceNoise = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const noise = seed / 0x80000000 - 1;
    low += .04 * (noise - low);
    mid += .20 * (noise - mid);
  };
  if (layer === "garage") {
    // Warm the filters from the end of the same noise sequence, so the wrap
    // sounds like any other sample transition and needs no fade to silence.
    for (let i = 0; i < samples.length; i++) advanceNoise();
    seed = 23;
  }
  for (let i = 0; i < samples.length; i++) {
    advanceNoise();
    const t = i / rate;
    if (layer === "garage") {
      samples[i] = low * .25 + mid * .035 + .016 * Math.sin(tau * 60 * t) + .008 * Math.sin(tau * 120 * t);
    } else {
      const window = Math.min(1, i / 3600, (samples.length - i - 1) / 3600);
      samples[i] = window * (low * .55 + mid * .12 * (.64 + .28 * Math.sin(tau * t / 4) + .08 * Math.sin(tau * t / 3)));
    }
  }
  return buffer;
}

const levels: Mix = { garage: .16, harbor: .42 };
type Playback = { source: AudioBufferSourceNode; gain: GainNode; level: number; recorded: boolean };
const layers: Layer[] = ["garage", "harbor"];

export function createSceneAmbience(
  runtime: SharedVehicleAudio,
  loadHarbor: () => Promise<AudioBuffer | null>,
) {
  const { context, output } = runtime;
  const sources: Partial<Record<Layer, Playback>> = {};
  const generated: Partial<Record<Layer, AudioBuffer>> = {};
  const releases: Partial<Record<Layer, ReturnType<typeof setTimeout>>> = {};
  let mix: Mix = { garage: 0, harbor: 0 };
  let harbor: AudioBuffer | null = null;
  let retiringHarbor: Playback | undefined;
  let requested = false, disposed = false;

  const stop = (voice: Playback, fade = 0) => {
    const now = context.currentTime;
    if (fade) smoothAudioParam(voice.gain.gain, 0, now, fade / 5);
    voice.source.stop(now + fade);
  };

  function apply(layer: Layer) {
    clearTimeout(releases[layer]);
    delete releases[layer];
    const current = sources[layer], level = mix[layer] * levels[layer];
    if (level <= 0) {
      if (!current) return;
      if (current.level !== 0) smoothAudioParam(current.gain.gain, 0, context.currentTime, .17);
      current.level = 0;
      releases[layer] = setTimeout(() => {
        stop(current);
        delete sources[layer];
        delete releases[layer];
      }, 900);
      return;
    }
    const recorded = layer === "harbor" && !!harbor;
    if (current && current.recorded === recorded) {
      if (current.level !== level) {
        smoothAudioParam(current.gain.gain, level, context.currentTime, .17);
        current.level = level;
      }
      return;
    }

    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = (recorded ? harbor : (generated[layer] ??= tone(context, layer)))!;
    source.loop = true;
    gain.gain.value = 0;
    source.connect(gain).connect(output);
    source.onended = () => {
      if (retiringHarbor?.source === source) retiringHarbor = undefined;
      source.disconnect();
      gain.disconnect();
    };
    source.start();
    smoothAudioParam(gain.gain, level, context.currentTime, .17);
    // Only Harbor can replace its generated source with a recording.
    if (current) { retiringHarbor = current; stop(current, .85); }
    sources[layer] = { source, gain, level, recorded };
  }

  function silence() {
    const fade = context.state === "running" ? .08 : 0;
    if (retiringHarbor) { stop(retiringHarbor, fade); retiringHarbor = undefined; }
    for (const layer of layers) {
      clearTimeout(releases[layer]);
      delete releases[layer];
      const current = sources[layer];
      if (current) stop(current, fade);
      delete sources[layer];
    }
  }

  return {
    update(next: Mix) {
      if (disposed || (mix.garage === next.garage && mix.harbor === next.harbor)) return;
      mix = next;
      for (const layer of layers) apply(layer);
      if (mix.harbor && !requested) {
        requested = true;
        void loadHarbor().then(buffer => {
          if (!disposed && buffer) {
            harbor = buffer;
            if (mix.harbor && context.state === "running") apply("harbor");
          }
        }).catch(() => { /* Generated shoreline tone remains available. */ });
      }
    },
    silence() {
      mix = { garage: 0, harbor: 0 };
      silence();
    },
    dispose() { disposed = true; silence(); },
  };
}
