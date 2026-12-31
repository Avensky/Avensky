import { smoothAudioParam } from "./sharedAudio.ts";

export type WeatherSurface = "street" | "roof" | "tunnel";
type WeatherInput = {
  rain: number;
  windMps: number;
  funnel?: number;
  speed: number;
  roadRush?: number;
  wetness?: number;
  ambience: number;
  tires?: number;
  surface: WeatherSurface;
  cabin: boolean;
};

const lengths = { rain: 7, wind: 11, impacts: 9, hiss: 5 };
type Layer = keyof typeof lengths;
const layers = Object.keys(lengths) as Layer[];
const buffers = new WeakMap<BaseAudioContext, Partial<Record<Layer, AudioBuffer>>>();

// Short independent loops have no common seam for almost an hour. Warm the
// filters with each loop's own tail and wrap every tap across the boundary.
function texture(context: BaseAudioContext, layer: Layer) {
  let bank = buffers.get(context);
  if (!bank) { bank = {}; buffers.set(context, bank); }
  const cached = bank[layer];
  if (cached) return cached;
  const rate = 12000;
  const buffer = context.createBuffer(1, lengths[layer] * rate, rate);
  const data = buffer.getChannelData(0);
  let seed = data.length + 37;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
  let low = 0, mid = 0, high = 0;
  for (let i = -1024; i < data.length; i++) {
    const n = data[i < 0 ? data.length + i : i];
    low += .025 * (n - low);
    mid += .13 * (n - mid);
    high += .52 * (n - high);
    if (i < 0) continue;
    if (layer === "wind") data[i] = low + .08 * mid;
    if (layer === "rain") data[i] = .45 * mid + .18 * (high - low);
    if (layer === "impacts") data[i] = .36 * mid;
    if (layer === "hiss") data[i] = .52 * (high - mid);
  }
  if (layer === "impacts" || layer === "rain") {
    const metal = layer === "impacts";
    const duration = metal ? 400 : 95;
    // Reuse a small palette of resonances instead of evaluating a sinusoid
    // for every sample of every impact when the first shower arrives.
    const taps = Array.from({ length: 12 }, (_, i) => {
      const hz = metal ? 320 + 80 * i : 1200 + 200 * i;
      return Float32Array.from({ length: duration }, (_, j) =>
        Math.min(1, j / 6) * (1 - j / duration) ** 4 * Math.sin(hz * 2 * Math.PI * j / rate));
    });
    for (let drop = 0; drop < lengths[layer] * (metal ? 84 : 185); drop++) {
      let start = Math.floor(random() * data.length);
      const tap = taps[Math.floor(random() * taps.length)];
      const amplitude = (metal ? .32 : .22) * random() ** 2;
      for (let j = 0; j < duration; j++) {
        data[start++] += amplitude * tap[j];
        if (start === data.length) start = 0;
      }
    }
  }
  bank[layer] = buffer;
  return buffer;
}

// Local road noise shares the wind loop and its 110 ms gain ramp. A full
// wake halves only this contribution, leaving gusts and storm cues intact.
export function roadAirRush(speedMps: number, strength = 0) {
  if (!Number.isFinite(speedMps)) return 0;
  const mph = speedMps / .44704;
  const speed = Math.max(0, Math.min(1, (mph - 30) / 40));
  const wake = Number.isFinite(strength) ? Math.max(0, Math.min(1, strength)) : 0;
  return .08 * speed * (1 - .5 * wake);
}

export function weatherMix(input: WeatherInput) {
  const { surface, cabin, rain, ambience } = input;
  const tunnel = surface === "tunnel", roof = surface === "roof";
  const shelter = tunnel ? .055 : roof ? .24 : 1;
  const outside = ambience * shelter * (cabin ? .32 : 1);
  const gust = Math.max(0, Math.min(1, (input.windMps - 2) / 13));
  const rolling = Math.max(0, Math.min(1, (input.speed - 2) / 22));
  return {
    rain: .20 * rain * outside,
    wind: (.27 * Math.max(gust, input.funnel ?? 0) + (input.roadRush ?? 0)) * outside,
    impacts: ambience * rain * (tunnel ? 0 : roof ? (cabin ? .16 : .31) : cabin ? .28 : .025),
    hiss: .17 * (input.wetness ?? rain) * rolling * outside * (input.tires ?? 1),
    thunder: (tunnel ? .21 : roof ? .61 : 1) * (cabin ? .63 : 1),
  };
}

type Voice = { source: AudioBufferSourceNode; gain: GainNode; level: number };

// AudioContext and OfflineAudioContext use the same generator. Supplying an
// explicit time queues preview transitions, while the live mixer replaces
// automation so the browser does not accumulate events over a long session.
export function createWeatherMixer({ context, output }: { context: BaseAudioContext; output: AudioNode }) {
  const voices: Partial<Record<Layer, Voice>> = {};
  let disposed = false;
  return {
    update(input: WeatherInput, at?: number) {
      const mix = weatherMix(input);
      if (disposed) return mix.thunder;
      for (const layer of layers) {
        const level = mix[layer];
        let voice = voices[layer];
        if (!voice) {
          if (level <= 0) continue;
          const source = context.createBufferSource(), gain = context.createGain();
          source.buffer = texture(context, layer);
          source.loop = true;
          gain.gain.value = 0;
          source.connect(gain).connect(output);
          source.onended = () => { source.disconnect(); gain.disconnect(); };
          source.start(at ?? context.currentTime);
          voice = voices[layer] = { source, gain, level: 0 };
        }
        if (Math.abs(level - voice.level) < .001 && (level > 0 || !voice.level)) continue;
        voice.level = level;
        if (at === undefined) smoothAudioParam(voice.gain.gain, level, context.currentTime, .11);
        else voice.gain.gain.setTargetAtTime(level, at, .11);
      }
      return mix.thunder;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const voice of Object.values(voices)) {
        const now = context.currentTime;
        if (context.state === "running") {
          smoothAudioParam(voice.gain.gain, 0, now, .015);
          voice.source.stop(now + .08);
        } else {
          voice.source.stop();
          voice.source.disconnect();
          voice.gain.disconnect();
        }
      }
    },
  };
}
