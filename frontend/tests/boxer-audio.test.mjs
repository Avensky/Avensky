import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { localBoxer, setLocalBoxer } from "../src/audio/localBoxer.ts";
import { audioRuntime } from "./helpers/vehicleAudioRuntime.mjs";
import { DEFAULT_VEHICLE_AUDIO as mix } from "../src/audio/audioSettings.ts";
import { createBoxerVoice, decodeBoxerBank, isBoxerCoupe, loadBoxerBank } from "../src/audio/boxerAudio.ts";
import { vehicleAudioProfile } from "../src/audio/audioProfiles.ts";
import { createVehicleAudioEngine } from "../src/audio/vehicleAudioEngine.ts";

// A generated mono fixture keeps private WAVs out of the test distribution.
function fixture() {
  const b = Buffer.alloc(253100);
  b.write("RIFF", 0); b.writeUInt32LE(b.length - 8, 4); b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(b.length - 44, 40);
  for (let i = 44; i < b.length; i += 2) b.writeInt16LE(Math.round(3000 * Math.sin(i * .05)), i);
  return b.buffer;
}
const wav = fixture();
const runtime = () => {
  const audio = audioRuntime();
  audio.context.createBuffer = (_, length, sampleRate) => {
    const data = new Float32Array(length);
    return { length, sampleRate, getChannelData: () => data, copyToChannel: x => data.set(x) };
  };
  return audio;
};
const level = source => source.connections[0].gain.value;
function drive(kit) {
  const audio = runtime(), { context, sources } = audio;
  const bank = decodeBoxerBank(context, wav);
  const voice = createBoxerVoice(context, bank);
  const state = {
    id: "driver", vehicleId: "brz", profile: vehicleAudioProfile("brz"), position: [0, 0, -1],
    running: true, load: 0, rpm: 6000, gear: 2, respawns: 0, slip: 0, rolling: 0, speed: 0,
    boost: false, engineSetup: { kit, stages: { turbo: kit === "factory" ? 0 : 2 } },
  };
  const tick = (load, settings = mix) => {
    context.currentTime += .05;
    state.load = load;
    return voice.update(state, settings);
  };
  const vents = () => sources.filter(s => !s.loop && (s.buffer === bank[12] || s.buffer === bank[13]));
  return { audio, bank, voice, state, sources, tick, vents };
}

test("only the boxer coupes share a validated recording per context, with fallback and retry", async t => {
  assert.deepEqual(["fr-s","frs","gt86","brz","ae86","camaro"].map(isBoxerCoupe), [true,true,true,true,false,false]);
  const { context } = runtime();
  assert.throws(() => decodeBoxerBank(context, wav.slice(0,-2)), /Invalid/);
  const bad = wav.slice(0);
  new Uint8Array(bad).fill(0, 44, 44 + 8192);
  assert.throws(() => decodeBoxerBank(context, bad), /Empty/);
  t.mock.method(globalThis, "fetch", () => assert.fail("No audio requests"));
  assert.equal(await loadBoxerBank(context), null);
  await assert.rejects(setLocalBoxer(new File([wav], "BRZ-Recordings.wav")));
  assert.equal(await localBoxer(), null);
  const bank = decodeBoxerBank(context, wav);
  assert.equal(bank.length, 14);
  for (const clip of bank) {
    assert.equal(clip.sampleRate, 24000);
    assert.ok(clip.getChannelData(0).every(s => Number.isFinite(s) && Math.abs(s) < 1));
  }
  if (process.env.BOXER_TEST_WAV) {
    const file = new File([readFileSync(process.env.BOXER_TEST_WAV)], "BRZ-Recordings.wav");
    assert.equal((await setLocalBoxer(file)).persisted, false);
    const installed = await loadBoxerBank(context);
    assert.ok(installed);
    assert.equal(installed, await loadBoxerBank(context));
    assert.notEqual(installed, await loadBoxerBank(runtime().context));
    await setLocalBoxer(null);
    assert.equal(await loadBoxerBank(context), null);
  }
});

test("single hiss and twin flutter spool independently, stay quiet on taps and vent once per loaded lift or shift", () => {
  const attacks = [];
  for (const kit of ["single","twin"]) {
    const { bank, tick, sources, state, vents, voice } = drive(kit);
    tick(0); tick(1); tick(1);
    const compressor = sources.find(s => s.buffer === bank[kit === "twin" ? 11 : 10]);
    attacks.push(level(compressor));
    tick(0);
    assert.equal(vents().length, 0, "100 ms tap");
    for (let i = 0; i < 35; i++) tick(1);
    const full = level(compressor);
    state.engineSetup.stages.turbo = 3;
    tick(1);
    assert.ok(level(compressor) > full);
    for (const input of [.7, .45, .25, .11, .16, .08, .02]) tick(input);
    assert.equal(vents().length, 1);
    assert.equal(vents()[0].buffer, bank[kit === "twin" ? 13 : 12]);
    for (let i = 0; i < 30; i++) tick(1);
    state.gear++;
    tick(1); tick(.1); tick(0);
    assert.equal(vents().length, 2);
    assert.equal(vents()[0].stops, 1);
    tick(0, { ...mix, turbo: 0 });
    assert.equal(vents()[1].stops, 1);
    assert.equal(level(compressor), 0);
    voice.stop();
    assert.ok(sources.every(s => s.stops === 1));
  }
  assert.ok(attacks[1] > attacks[0]);
});

test("recorded supercharger uses its own bands, with no generated whistle, valve or lost nitrous", () => {
  for (const kit of ["factory", "blower"]) {
    const { audio, bank, tick, sources, state, vents, voice } = drive(kit);
    const graph = createVehicleAudioEngine(() => audio);
    const ear = { position: [0, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] };
    state.boost = true;
    graph.update([state], ear, mix, .05, 0, { id: state.id, feed: tick(1) });
    assert.ok(sources.every(s => s.buffer), "no oscillator");
    assert.ok(sources.at(-1).connections[0].connections[0].gain.value > 0);
    const count = sources.length;
    for (let i = 0; i < 200; i++) tick(1);
    const loaded = sources.find(s => s.buffer === bank[7]);
    if (kit === "factory") assert.equal(loaded, undefined);
    else {
      assert.ok(level(loaded) > 0);
      const pitch = loaded.playbackRate.value;
      tick(0);
      assert.equal(loaded.playbackRate.value, pitch);
      tick(1, { ...mix, turbo: 0 });
      assert.equal(level(loaded), 0);
    }
    state.gear++;
    tick(0);
    assert.equal(vents().length, 0);
    assert.equal(sources.length, count);
    graph.dispose();
    voice.stop();
    assert.ok(sources.every(s => s.stops === 1));
  }
});

test("kit change, respawn and long pauses clear all previous pressure and release sounds", () => {
  const { audio, tick, state, sources, voice, vents } = drive("twin");
  for (const change of [
    () => state.respawns++,
    () => { state.engineSetup.kit = "single"; },
    () => { audio.context.currentTime += 1; },
  ]) {
    for (let i = 0; i < 26; i++) tick(1);
    tick(0);
    const latest = vents().at(-1);
    assert.equal(latest.stops, 0);
    const existing = [...sources];
    change(); tick(0);
    assert.ok(existing.every(s => s.stops === 1));
    assert.equal(vents().at(-1), latest);
  }
  voice.stop();
});

test("the intake responds to a brief pedal press between packets without changing crank pitch", () => {
  const { tick, sources, state, voice } = drive("factory");
  state.rpm = 900;
  tick(0);
  const low = sources[1], initial = level(low), speed = low.playbackRate.value;
  state.pedalRev = true;
  tick(0);
  assert.ok(level(low) > initial);
  assert.equal(low.playbackRate.value, speed);
  state.pedalRev = false;
  for (let i = 0; i < 24; i++) tick(0);
  assert.ok(level(low) < .001);
  voice.stop();
});

test("the default single and twin effects also distinguish quick blips from gradual lifts", () => {
  for (const kit of ["single", "twin"]) {
    const { audio, state } = drive(kit);
    const graph = createVehicleAudioEngine(() => audio);
    const ear = { position: [0, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] };
    function tick(load) {
      state.load = load;
      audio.context.currentTime += .05;
      graph.update([state], ear, mix);
      return audio.sources.at(-1).connections[0].connections[0].gain.value;
    }
    tick(0); tick(1); tick(1);
    assert.equal(tick(0), 0);
    for (let i = 0; i < 25; i++) tick(1);
    tick(.65); tick(.4); tick(.25);
    const vent = tick(.1);
    assert.ok(vent > 0);
    state.gear++;
    assert.ok(tick(0) < vent);
    graph.dispose();
  }
});
