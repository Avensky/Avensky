import { playPedalRev } from "./pedalRev.ts";
import { referenceRpm, starterBank, starterBlend } from "./starterRpmLayers.ts";
import { smoothAudioParam, type SharedVehicleAudio } from "./sharedAudio.ts";

/** The installed Miata 1.6 recording is an explicitly temporary starter-coupe
 * stand-in, not a BRZ recording or a replacement for every engine family. */
export const usesRecordedStarterEngine = (vehicleId: string) =>
  vehicleId === "ae86" || vehicleId === "brz" || vehicleId === "frs" || vehicleId === "fr-s" || vehicleId === "gt86";

/** One continuous engine mix moves between outputs without restarting its loops. */
export type ExternalEngineFeed = { induction?: boolean; route(destination: AudioNode | null): void };
export type RecordedEngineInput = { rpm: number; load: number; engines: number; duck?: number; pedalRev?: boolean; pull?: AudioBuffer };
const clamp = (value: number, min: number, max: number, fallback = min) =>
  Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

export function recordedEngineEnvelope(input: RecordedEngineInput) {
  const load = clamp(input.load, 0, 1);
  const cruise = clamp((input.rpm - 1050) / 700, 0, 1) * (1 - load) ** 2;
  return {
    // Retain the recording as a quieter texture above idle.
    rate: clamp(Math.pow(clamp(input.rpm, 650, 15000, 900) / 900, .38), .8, 2.6),
    level: .85 * clamp(input.engines, 0, 1) * (1 + load * .2) * (1 - .48 * cruise) * clamp(input.duck ?? 1, 0, 1),
    cutoff: 3200 + load * 2600 - 1400 * cruise,
  };
}

export function createRecordedEngineContinuity() {
  type Voice = {
    rev?: ReturnType<typeof playPedalRev>; accent: number;
    load: number; overrun: number; updated: number;
    owner: object; runtime: SharedVehicleAudio; buffer: AudioBuffer;
    layers: { source: AudioBufferSourceNode; level: GainNode }[];
    filter: BiquadFilterNode; gain: GainNode; feed: ExternalEngineFeed;
  };
  let voice: Voice | undefined;
  const stop = (owner?: object) => {
    if (!voice || (owner && voice.owner !== owner)) return;
    const old = voice;
    voice = undefined;
    old.rev?.stop();
    old.gain.gain.cancelScheduledValues(0);
    old.gain.gain.setValueAtTime(0, old.runtime.context.currentTime);
    for (const { source, level } of old.layers) {
      try { source.stop(); } catch { /* Closed contexts may already have ended. */ }
      source.disconnect();
      level.disconnect();
    }
    old.filter.disconnect(); old.gain.disconnect();
  };
  return {
    update(owner: object, runtime: SharedVehicleAudio, buffer: AudioBuffer, input: RecordedEngineInput) {
      if (runtime.context.state !== "running" || !Number.isFinite(input.engines) || input.engines <= 0) { stop(owner); return; }
      if (voice && (voice.owner !== owner || voice.runtime.context !== runtime.context || voice.buffer !== buffer)) stop();
      const envelope = recordedEngineEnvelope(input), now = runtime.context.currentTime;
      const blend = starterBlend(input.rpm, input.load);
      const rate = (index: number) => index === 0 ? envelope.rate : blend.speed / referenceRpm[index - 1];
      if (!voice) {
        const filter = runtime.context.createBiquadFilter(), gain = runtime.context.createGain();
        filter.type = "lowpass"; filter.frequency.value = envelope.cutoff; filter.Q.value = .7;
        gain.gain.value = 0;
        filter.connect(gain).connect(runtime.output);
        const layers = [buffer, ...starterBank(runtime.context)].map((clip, index) => {
          const source = runtime.context.createBufferSource(), level = runtime.context.createGain();
          source.buffer = clip; source.loop = true; source.playbackRate.value = rate(index);
          level.gain.value = 0;
          source.connect(level).connect(filter);
          return { source, level };
        });
        let destination: AudioNode | null = runtime.output;
        const feed: ExternalEngineFeed = {
          route(next) {
            if (voice?.feed !== feed || destination === next) return;
            gain.disconnect();
            if (next) gain.connect(next);
            destination = next;
          },
        };
        voice = { owner, runtime, buffer, layers, filter, gain, feed, accent: 0, load: clamp(input.load,0,1), overrun: 0, updated: now };
        for (const layer of layers) layer.source.start(now);
      }
      // A short, dark exhaust tail follows a pedal release. RPM remains the
      // sole pitch source. Expire stale samples after pause or an audio stall.
      const dt = now - voice.updated, load = clamp(input.load, 0, 1);
      if (input.pedalRev && input.pull) {
        voice.rev?.stop(true);
        voice.rev = playPedalRev(runtime.context, voice.filter, input.pull, load);
      }
      // The synthesized mid layer covers a missing or still-decoding pull.
      voice.accent = input.pedalRev && !input.pull ? .38 : voice.accent * Math.exp(-Math.max(0, dt) / .12);
      const bed = voice.rev?.active ? .55 : 1;
      const release = clamp((voice.load - load - .12) * 1.5, 0, 1) * clamp((blend.speed - 1400) / 2600, 0, 1);
      voice.overrun = dt < 0 || dt > .35 ? 0 :
        Math.max(release, voice.overrun * Math.exp(-dt / .24)) * (1 - load);
      voice.load = load;
      voice.updated = now;
      for (const [index, layer] of voice.layers.entries()) {
        smoothAudioParam(layer.source.playbackRate, rate(index), now, .09);
        const level = index === 0 ? blend.idle : index === 1 ? blend.mid + .26 * voice.overrun + voice.accent : blend.high;
        smoothAudioParam(layer.level.gain, level * bed, now, .055);
      }
      smoothAudioParam(voice.filter.frequency, envelope.cutoff - 850 * voice.overrun, now, .075);
      smoothAudioParam(voice.gain.gain, envelope.level, now, .09);
      return voice.feed;
    },
    transfer(from: object, to: object) {
      if (voice?.owner !== from) return false;
      voice.owner = to;
      return true;
    },
    stop,
    owns(owner: object) { return voice?.owner === owner; },
  };
}
