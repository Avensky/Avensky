// Short, crank-aligned excerpts of real dyno pulls. See BOXER-CREDITS.md.
// Read PCM directly so browser resampling cannot shift a loop boundary.
import { createTurboResponse } from "./turboResponse.ts";
import { localBoxer } from "./localBoxer.ts";
import type { VehicleAudioSettings } from "./audioSettings.ts";
import type { ExternalEngineFeed } from "./recordedEngineContinuity.ts";
import { smoothAudioParam as ramp } from "./sharedAudio.ts";
import type { VehicleSoundState } from "./vehicleSoundModel.ts";
import type { Kit } from "../vehicles/engine/engineBuild.ts";

const rate = 24000;
const cycle = 512; // 720 crank degrees
const lengths = [4096, 8192, 8192, 8192, 8192, 8192, 8192, 8192, 6144, 6144, 12000, 12000, 16800, 12000];
const size = 44 + 2 * lengths.reduce((a, b) => a + b);
export const isBoxerCoupe = (id: string) => ["brz", "frs", "fr-s", "gt86"].includes(id);
export type BoxerBank = readonly AudioBuffer[];
const cached = new WeakMap<BaseAudioContext, { bytes: ArrayBuffer; bank: BoxerBank }>();

export function decodeBoxerBank(context: BaseAudioContext, bytes: ArrayBuffer): BoxerBank {
  const v = new DataView(bytes);
  if (v.byteLength !== size || v.getUint32(0) !== 0x52494646 || v.getUint32(8) !== 0x57415645 ||
      v.getUint32(12) !== 0x666d7420 || v.getUint32(16, true) !== 16 ||
      v.getUint16(20, true) !== 1 || v.getUint16(22, true) !== 1 ||
      v.getUint32(24, true) !== rate || v.getUint16(34, true) !== 16 ||
      v.getUint32(36) !== 0x64617461 || v.getUint32(40, true) !== size - 44)
    throw Error("Invalid boxer recording");
  let offset = 44;
  return lengths.map(length => {
    const buffer = context.createBuffer(1, length, rate);
    const pcm = buffer.getChannelData(0);
    let energy = 0;
    for (let i = 0; i < length; i++, offset += 2) {
      pcm[i] = v.getInt16(offset, true) / 32768;
      energy += pcm[i] * pcm[i];
    }
    if (energy < length * .0001) throw Error("Empty boxer recording");
    return buffer;
  });
}

export async function loadBoxerBank(context: BaseAudioContext) {
  const recording = await localBoxer();
  if (!recording) { cached.delete(context); return null; }
  const { bytes } = recording;
  const prior = cached.get(context);
  if (prior?.bytes === bytes) return prior.bank;
  try {
    const bank = decodeBoxerBank(context, bytes);
    cached.set(context, { bytes, bank });
    return bank;
  } catch { return null; }
}

const unit = (x: number) => Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0;
function fade(x: number, low: number, high: number) {
  const f = unit((x - low) / (high - low));
  return f * f * (3 - 2 * f);
}

// One local voice. The driver's throttle changes the mix, never the simulation.
// All continuous layers start on the same sample and advance on one crank clock.
export function createBoxerVoice(context: BaseAudioContext, bank: BoxerBank) {
  const out = context.createGain();
  // Allow headroom alongside the radio, drivetrain and nearby vehicles.
  out.gain.value = .53;
  const exhaust = context.createBiquadFilter();
  exhaust.type = "lowshelf";
  exhaust.frequency.value = 220;
  exhaust.connect(out);
  const intake = context.createBiquadFilter();
  intake.type = "lowpass";
  intake.Q.value = .65;
  intake.connect(exhaust);
  let destination: AudioNode | null = null;
  let starter: ExternalEngineFeed | undefined;
  const feed: ExternalEngineFeed = {
    induction: true,
    route(next) {
      starter?.route(next);
      if (next === destination) return;
      out.disconnect();
      if (next) out.connect(next);
      destination = next;
    },
  };
  function play(index: number, speed: number, now: number, loop = true) {
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = bank[index];
    source.loop = loop;
    source.playbackRate.value = speed;
    gain.gain.value = 0;
    source.connect(gain).connect(index < 10 ? intake : out);
    source.start(now);
    return { source, gain };
  }
  type Layer = ReturnType<typeof play>;
  const layers: Layer[] = [];
  let spool: Layer | undefined, valve: Layer | undefined;
  let kit: Kit | undefined, previousGear = 0, respawns = 0, lastTime = 0;
  const turbo = createTurboResponse();
  let ventLevel = 0, accent = 0, tail = 0, previousLoad = 0;
  function end(layer: Layer) {
    layer.source.onended = null;
    layer.source.stop();
    layer.source.disconnect();
    layer.gain.disconnect();
  }
  function reset() {
    for (const layer of layers) if (layer) end(layer);
    layers.length = 0;
    if (spool) end(spool);
    if (valve) end(valve);
    spool = valve = undefined;
    kit = undefined;
    turbo.reset();
    accent = tail = 0;
  }

  function update(state: VehicleSoundState, settings: VehicleAudioSettings, previous?: ExternalEngineFeed) {
    starter = previous;
    const now = context.currentTime, rpm = Number.isFinite(state.rpm) ? Math.max(650, Math.min(8000, state.rpm)) : 900;
    const speed = rpm * cycle / (120 * rate), load = unit(state.load);
    const setup = state.engineSetup, hardware = setup?.kit ?? "factory";
    const twin = hardware === "twin", blower = hardware === "blower";
    const stage = unit((setup?.stages.turbo ?? 0) / 3);
    if (hardware !== kit || state.respawns !== respawns || now - lastTime > .4 || now < lastTime) {
      reset();
      kit = hardware;
      respawns = state.respawns;
      previousGear = state.gear;
      previousLoad = load;
      lastTime = now;
      // Only blower builds need the three additional Vortech bands.
      for (let i = 0; i < 10; i++) {
        if (i >= 5 && i <= 7 && !blower) continue;
        layers[i] = play(i, speed, now);
      }
      if (twin || kit === "single") spool = play(twin ? 11 : 10, .5, now);
    }
    const dt = Math.min(.2, now - lastTime);
    lastTime = now;
    // A press between two packets opens the intake immediately. No separate
    // starter-car pull, fixed RPM sweep or replay after a delayed download.
    accent = state.pedalRev ? 1 : accent * Math.exp(-dt / .105);
    tail = Math.max(tail * Math.exp(-dt / .19), unit((previousLoad - load) * 1.4)) * (1 - load);
    previousLoad = load;
    const open = Math.max(load, .8 * accent);
    const rise = fade(rpm, 875, 2050);
    const mid = fade(rpm, 2050, 3350), high = fade(rpm, 3350, 4750), top = fade(rpm, 4750, 6650);
    const coast = fade(rpm, 2500, 5550);
    const lift = (1 - open) * (.22 + .22 * tail) * rise;
    const drive = (.16 + .55 * open) * rise + .16 * accent;
    const superMix = blower ? unit(settings.turbo * (1.65 + .45 * stage)) * (.3 + .7 * open) : 0;
    const engines = unit(settings.engines);
    function band(i: number, volume: number) {
      const layer = layers[i];
      ramp(layer.source.playbackRate, speed, now, .038);
      ramp(layer.gain.gain, engines * volume, now, accent > .8 ? .012 : .036);
    }
    band(0, (.23 + .12 * open) * (1 - rise));
    band(1, drive * (1 - mid));
    band(2, drive * (mid - high) * (1 - superMix));
    band(3, drive * (high - top) * (1 - superMix));
    band(4, drive * top * (1 - superMix));
    if (blower) {
      band(5, drive * (mid - high) * superMix);
      band(6, drive * (high - top) * superMix);
      band(7, drive * top * superMix);
    }
    band(8, lift * (1 - coast));
    band(9, lift * coast);
    ramp(exhaust.gain, 4 * unit((setup?.stages.exhaust ?? 0) / 3), now);
    ramp(intake.frequency, 1650 + open * (4500 + 2200 * unit((setup?.stages.intake ?? 0) / 3)), now, .035);

    if (spool) {
      const level = unit(settings.turbo) * (1 + .36 * stage);
      const vent = turbo.step(twin, rpm, load, state.gear !== previousGear, dt);
      const pressure = turbo.pressure;
      if (vent && level > 0) {
        ventLevel = .56 * vent;
        if (valve) end(valve);
        const burst = play(twin ? 13 : 12, (twin ? 1.07 : .96) * (.88 + pressure * .12), now, false);
        valve = burst;
        burst.source.onended = () => {
          burst.source.disconnect();
          burst.gain.disconnect();
          if (valve === burst) valve = undefined;
        };
        burst.gain.gain.value = ventLevel * level;
      }
      previousGear = state.gear;
      ramp(spool.source.playbackRate, twin ? .61 + .56 * pressure : .19 + .25 * pressure, now, .062);
      ramp(spool.gain.gain, level * pressure * (twin ? .22 : .27), now, .04);
      if (valve && !level) { end(valve); valve = undefined; }
      else if (valve) ramp(valve.gain.gain, ventLevel * level, now, .015);
    }
    return feed;
  }
  return {
    update,
    stop() { reset(); feed.route(null); intake.disconnect(); exhaust.disconnect(); },
  };
}
