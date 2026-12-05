import { smoothAudioParam, type SharedVehicleAudio } from "./sharedAudio.ts";

/** The installed Miata 1.6 recording is an explicitly temporary starter-coupe
 * stand-in, not a BRZ recording or a replacement for every engine family. */
export const usesRecordedStarterEngine = (vehicleId: string) =>
  vehicleId === "ae86" || vehicleId === "brz" || vehicleId === "fr-s" || vehicleId === "gt86";

/** A continuously running source can move between outputs without a second
 * source, a phase restart, or disconnecting the world's tire/turbo voices. */
export type ExternalEngineFeed = { route(destination: AudioNode | null): void };
export type RecordedEngineInput = { rpm: number; load: number; engines: number; duck?: number };
const clamp = (value: number, min: number, max: number, fallback = min) =>
  Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

export function recordedEngineEnvelope(input: RecordedEngineInput) {
  const load = clamp(input.load, 0, 1);
  const cruise = clamp((input.rpm - 1050) / 700, 0, 1) * (1 - load) ** 2;
  return {
    // One steady loop is not a multi-RPM sample bank. Keep transposition modest
    // until more licensed recordings exist instead of repeating a rev-up take.
    rate: clamp(Math.pow(clamp(input.rpm, 650, 15000, 900) / 900, .38), .8, 2.6),
    level: .85 * clamp(input.engines, 0, 1) * (1 + load * .2) * (1 - .48 * cruise) * clamp(input.duck ?? 1, 0, 1),
    cutoff: 3200 + load * 2600 - 1400 * cruise,
  };
}

export function createRecordedEngineContinuity() {
  type Voice = {
    owner: object; runtime: SharedVehicleAudio; buffer: AudioBuffer; source: AudioBufferSourceNode;
    filter: BiquadFilterNode; gain: GainNode; feed: ExternalEngineFeed;
  };
  let voice: Voice | undefined;
  const stop = (owner?: object) => {
    if (!voice || (owner && voice.owner !== owner)) return;
    const old = voice;
    voice = undefined;
    old.gain.gain.cancelScheduledValues(0);
    old.gain.gain.setValueAtTime(0, old.runtime.context.currentTime);
    try { old.source.stop(); } catch { /* Closed contexts may already have ended. */ }
    old.source.disconnect(); old.filter.disconnect(); old.gain.disconnect();
  };
  return {
    update(owner: object, runtime: SharedVehicleAudio, buffer: AudioBuffer, input: RecordedEngineInput) {
      if (runtime.context.state !== "running" || !Number.isFinite(input.engines) || input.engines <= 0) { stop(owner); return; }
      if (voice && (voice.owner !== owner || voice.runtime.context !== runtime.context || voice.buffer !== buffer)) stop();
      const envelope = recordedEngineEnvelope(input), now = runtime.context.currentTime;
      if (!voice) {
        const source = runtime.context.createBufferSource(), filter = runtime.context.createBiquadFilter(), gain = runtime.context.createGain();
        source.buffer = buffer; source.loop = true; source.playbackRate.value = envelope.rate;
        filter.type = "lowpass"; filter.frequency.value = envelope.cutoff; filter.Q.value = .7;
        gain.gain.value = 0;
        source.connect(filter).connect(gain).connect(runtime.output);
        let destination: AudioNode | null = runtime.output;
        const feed: ExternalEngineFeed = {
          route(next) {
            if (voice?.feed !== feed || destination === next) return;
            gain.disconnect();
            if (next) gain.connect(next);
            destination = next;
          },
        };
        voice = { owner, runtime, buffer, source, filter, gain, feed };
        source.start();
      }
      smoothAudioParam(voice.source.playbackRate, envelope.rate, now, .09);
      smoothAudioParam(voice.filter.frequency, envelope.cutoff, now, .12);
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
