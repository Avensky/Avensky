import test from "node:test";
import assert from "node:assert/strict";
import { scheduledProgram, scheduleAt } from "../src/store/radio/schedule.ts";
import stations from "../src/store/radio/stations.json" with { type: "json" };
import media from "../scripts/radio-media.json" with { type: "json" };

test("daily shows follow local time across midnight", () => {
  const hours = [22,22,2,2,2,2,6,6,6,6,6,6,12,12,12,12,12,17,17,17,17,17,22,22];
  assert.deepEqual(hours.map((_, i) => scheduleAt(i, "moonlight").hour), hours);
  assert.equal(scheduleAt(23, "ruido").nextHour, 2);
  assert.equal(scheduleAt(1, "perreo").next, "Confesiones de madrugada");
});

test("night dedication waits until the call ends, then the music gets more space", () => {
  let hour = 21;
  const gap = ms => ({ text: "", ms });
  function* caller() {
    yield { text: "Hello?" };
    yield gap(650);
    yield { text: "Still here." };
    yield gap(30000);
    yield gap(30000);
  }
  const program = scheduledProgram("midnight-pass", caller(), () => hour);
  const next = () => program.next().value;
  assert.equal(next().text, "Hello?");
  hour = 22;
  assert.equal(next().ms, 650);
  assert.equal(next().text, "Still here.");
  assert.equal(next().segment, "Underground dedications");
  assert.equal(next().ms, 45000);
  assert.equal(next().ms, 45000);
});

test("Ruido and Moonlight open in their own voices and only announce a new block once", () => {
  let hour = 11;
  const program = scheduledProgram("ruido", undefined, () => hour);
  assert.match(program.next().value.text, /Soy Sol/);
  assert.equal(program.next().value.text, "");
  assert.equal(program.next().value.text, "");
  hour++;
  assert.equal(program.next().value.segment, "A todo volumen");
  assert.equal(scheduledProgram("moonlight").next().value.speaker, "Lin");
});

test("all 82 full tracks have unique, pinned recordings", () => {
  const tracks = stations.flatMap(s => s.tracks);
  assert.equal(tracks.length, 82);
  assert.equal(new Set(media.map(m => m.sha256)).size, 82);
  assert.deepEqual(tracks.map(t => t.file).sort(), media.map(m => m.file).sort());
  assert.equal(tracks.filter(t => t.credit?.includes("魔王魂")).length, 13);
});
