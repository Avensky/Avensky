import test from "node:test";
import assert from "node:assert/strict";
import { createSceneAmbience, sceneAmbienceMix } from "../src/audio/sceneAmbienceMixer.ts";
import { DEFAULT_VEHICLE_AUDIO, sanitizeVehicleAudio } from "../src/audio/audioSettings.ts";

const garageRoute = {
  screen: "main", loading: false, holdingGarage: false, outside: false, shutterOpen: false, harborWorld: false,
};
const mix = patch => sceneAmbienceMix({ ...garageRoute, ...patch });
const exterior = mix({ outside: true });

test("garage ambience carries through the shutter and fades to the same Harbor mix at world paint", () => {
  assert.deepEqual(mix({}), { garage: 1, harbor: 0 });
  assert.deepEqual(mix({ screen: "welcome" }), mix({}));
  const doorway = mix({ shutterOpen: true });
  assert.ok(doorway.garage > 0 && doorway.garage < 1 && doorway.harbor > 0 && doorway.harbor < 1);
  assert.deepEqual(exterior, { garage: 0, harbor: 1 });
  assert.deepEqual(mix({ screen: "sandbox", loading: true, holdingGarage: true }), exterior);
  assert.deepEqual(mix({ screen: "sandbox", harborWorld: true }), exterior);
  assert.deepEqual(mix({ screen: "sandbox" }), { garage: 0, harbor: 0 });
  assert.deepEqual(mix({ screen: "sandbox", loading: true, harborWorld: true }), { garage: 0, harbor: 0 });
  assert.deepEqual(mix({ screen: "world_builder" }), { garage: 0, harbor: 0 });
});

function runtime() {
  const sources = [];
  const node = () => ({ connect: next => next, disconnect() {} });
  const context = {
    currentTime: 2, state: "running",
    createGain: () => ({ ...node(), gain: { value: 0, cancelScheduledValues() {},
      setValueAtTime(v) { this.value = v; }, setTargetAtTime(v) { this.value = v; } } }),
    createBuffer: (_, length) => {
      const samples = new Float32Array(length);
      return { getChannelData: () => samples };
    },
    createBufferSource() {
      const source = { ...node(), stops: [], start() {}, stop(time) { this.stops.push(time); },
        connect(gain) { this.gain = gain.gain; return gain; } };
      sources.push(source);
      return source;
    },
  };
  return { context, output: node(), sources };
}

test("the quiet garage loop holds its noise level through the wrap", () => {
  const audio = runtime();
  const mixer = createSceneAmbience(audio, async () => null);
  mixer.update(mix({}));
  const [garage] = audio.sources;
  const samples = garage.buffer.getChannelData(0);
  const rmsDifference = (start, end) => {
    let squares = 0;
    for (let i = start; i < end; i++) squares += (samples[i] - samples[i - 1]) ** 2;
    return Math.sqrt(squares / (end - start));
  };
  const interior = rmsDifference(60000, 61200);
  assert.ok(rmsDifference(1, 1201) > .85 * interior, "the start has full room tone");
  assert.ok(rmsDifference(samples.length - 1200, samples.length) > .85 * interior, "the end has full room tone");
  assert.ok(Math.abs(samples[0] - samples.at(-1)) < 4 * interior, "the wrap has no click");
  assert.equal(garage.gain.value, .16);
  assert.equal(garage.loop, true);
  assert.deepEqual(garage.stops, []);
  mixer.dispose();
});

test("the recorded Harbor layer stays alive across arrival and replaces the fallback once", async () => {
  const audio = runtime();
  let ready;
  const mixer = createSceneAmbience(audio, () => new Promise(resolve => { ready = resolve; }));
  mixer.update(mix({}));
  mixer.update(mix({ shutterOpen: true }));
  assert.equal(audio.sources.length, 2, "one garage bed and one generated shoreline");
  const recording = {};
  ready(recording);
  await Promise.resolve();
  assert.equal(audio.sources.at(-1).buffer, recording);
  assert.equal(audio.sources.at(-1).loop, true);
  const harbor = audio.sources.at(-1), fallback = audio.sources[1];
  assert.deepEqual(fallback.stops, [2.85]);
  mixer.update(exterior);
  mixer.update(mix({ screen: "sandbox", harborWorld: true }));
  assert.equal(audio.sources.length, 3);
  assert.deepEqual(harbor.stops, []);
  mixer.silence();
  assert.deepEqual(harbor.stops, [2.08]);
  assert.deepEqual(fallback.stops, [2.85, 2.08], "mute also stops the fading shoreline");
  mixer.dispose();
});

test("a Harbor response during suspension is saved for resume and old settings inherit a default", async () => {
  const audio = runtime();
  let ready;
  const mixer = createSceneAmbience(audio, () => new Promise(resolve => { ready = resolve; }));
  mixer.update(exterior);
  audio.context.state = "suspended";
  mixer.silence();
  const recording = {};
  ready(recording);
  await Promise.resolve();
  assert.equal(audio.sources.length, 1);
  audio.context.state = "running";
  mixer.update(exterior);
  assert.equal(audio.sources.at(-1).buffer, recording);
  mixer.dispose();
  assert.equal(sanitizeVehicleAudio({ master: .4 }).ambience, DEFAULT_VEHICLE_AUDIO.ambience);
  assert.equal(sanitizeVehicleAudio({ ambience: -1 }).ambience, 0);
});
