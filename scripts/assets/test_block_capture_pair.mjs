import assert from "node:assert/strict";
import test from "node:test";
import { PerformanceRecorder } from "../../frontend/src/performance/measurements.ts";
import { compareBlockCaptures } from "./block_capture_pair.mjs";

function example() {
  const location = { chunk: [0, 0], position: [-130, 2, 17], yaw: 0 };
  const run = { id: 1, startedAt: "2026-12-11T00:00:00Z", durationMs: 5000, frameCount: 250, snapshotHz: 30,
    frameSamplesMs: Array(250).fill(20), startLocation: location, endLocation: location,
    timeline: [0, 4900].map(timeMs => ({ timeMs, location, metrics: { textures: 12 } })),
    settings: { map: "mini_san_diego", roster: [["first", "brz"]], camera: "FIRST_PERSON", editor: false, cityQuality: "high",
      viewport: [800, 600], devicePixelRatio: 1, userAgent: "synthetic", sky: "day" } };
  const cold = { schemaVersion: 1, runs: [run] }, warm = structuredClone(cold);
  warm.runs[0].startedAt = "2026-12-11T00:00:10Z";
  warm.runs[0].settings.roster[0][0] = "reconnected";
  const receipt = { runId: 1, revision: "a".repeat(40), block: "museum", device: "fixture", view: "fixed", weather: "clear",
    texture: { responseStatus: 200, sameOrigin: true, workerStart: 0, urlSha256: "d".repeat(64),
      navigationStartMs: Date.parse(run.startedAt) - 6000, responseEndMs: Date.parse(run.startedAt) - 4000, sha256: "b".repeat(64), encodedBodySize: 1000, transferSize: 1300 } };
  const pair = { cold: receipt, warm: structuredClone(receipt) };
  pair.warm.texture.transferSize = 0;
  pair.warm.texture.navigationStartMs += 12000;
  pair.warm.texture.responseEndMs += 12000;
  return [cold, warm, pair];
}

test("matched texture receipts agree on decoded HTTP body length when both report it", () => {
  const [cold, warm, pair] = example();
  const compare = () => compareBlockCaptures(cold, warm, pair);
  pair.cold.texture.decodedBodySize = 2048;
  pair.warm.texture.decodedBodySize = 2047;
  assert.throws(compare, /decoded texture response size/);
  pair.warm.texture.decodedBodySize = 2048;
  assert.equal(compare().warm.decodedBodyBytes, 2048);
  delete pair.cold.texture.decodedBodySize;
  assert.equal(compare().cold.decodedBodyBytes, null);
  for (const invalid of [0, -1, 1.5, null]) {
    pair.warm.texture.decodedBodySize = invalid;
    assert.throws(compare, /decoded texture response size/);
  }
});

test("paired exports distinguish delivery, post-ready frames and visual review", () => {
  const [cold, warm, pair] = example();
  cold.runs[0].frameSamplesMs[0] = 110;
  const result = compareBlockCaptures(cold, warm, pair);
  assert.deepEqual([result.cold.stalls100Ms, result.warm.stalls100Ms], [1, 0]);
  assert.deepEqual([result.cold.transferBytes, result.warm.transferBytes], [1300, 0]);
  assert.equal(result.warm.frameP95Ms, 20);
  assert.equal(result.cold.peakSampledTextures, 12);
  assert.equal(result.visualQuality, "unassessed");
});

test("paired exports retain the complete measured frame interval distribution", () => {
  const [cold, warm, pair] = example();
  cold.runs[0].frameSamplesMs = Array.from({length: 250}, (_, index) => index % 2 ? 30 : 10);
  const result = compareBlockCaptures(cold, warm, pair);
  assert.deepEqual({
    samples: result.cold.frames,
    mean: result.cold.frameMeanMs,
    p50: result.cold.frameP50Ms,
    p95: result.cold.frameP95Ms,
    p99: result.cold.frameP99Ms,
    stddev: result.cold.frameStddevMs,
  }, {samples: 250, mean: 20, p50: 10, p95: 30, p99: 30, stddev: 10});
  assert.deepEqual({mean: result.warm.frameMeanMs, stddev: result.warm.frameStddevMs},
    {mean: 20, stddev: 0});
});

test("equal frame intervals can represent different rendered workloads", () => {
  const [cold, warm, pair] = example();
  const summary = p95 => ({ count: 250, p95 });
  cold.runs[0].metrics = { drawCalls: summary(18), triangles: summary(3400) };
  warm.runs[0].metrics = { drawCalls: summary(6), triangles: summary(0) };
  const compare = () => compareBlockCaptures(cold, warm, pair);
  const result = compare();
  assert.equal(result.cold.frameP95Ms, result.warm.frameP95Ms);
  assert.deepEqual([result.cold.drawCallsP95, result.cold.trianglesP95], [18, 3400]);
  assert.deepEqual([result.warm.drawCallsP95, result.warm.trianglesP95], [6, 0]);
  assert.equal(result.visualQuality, "unassessed");
  delete warm.runs[0].metrics;
  assert.equal(compare().warm.trianglesP95, null);
  warm.runs[0].metrics = { drawCalls: { count: 0, p95: 0 } };
  assert.throws(compare, /drawCalls/);
});

test("paired block captures expose detail, proxy and preparation counts independently of frame pacing", () => {
  const [cold, warm, pair] = example();
  for (const [archive, detailed, proxies, pending] of [[cold, 1, 5, 2], [warm, 6, 0, 0]]) {
    const run = archive.runs[0];
    run.metrics = {};
    for (const [key, count] of Object.entries({cityDetailedChunks: detailed,
      cityProxyChunks: proxies, cityPendingAssets: pending})) {
      run.metrics[key] = {count: run.frameCount, p95: count};
      run.timeline[1].metrics[key] = count;
    }
  }
  Object.assign(cold.runs[0].timeline[0].metrics,
    {cityDetailedChunks: 0, cityProxyChunks: 6, cityPendingAssets: 2});
  Object.assign(warm.runs[0].timeline[0].metrics,
    {cityDetailedChunks: 1, cityProxyChunks: 5, cityPendingAssets: 1});
  const compare = () => compareBlockCaptures(cold, warm, pair);
  const report = compare();
  assert.equal(report.cold.frameP95Ms, report.warm.frameP95Ms);
  assert.equal(report.cold.peakSampledTextures, report.warm.peakSampledTextures);
  assert.equal(report.cold.cityStreaming.cityProxyChunks.frames.p95, 5);
  assert.deepEqual(report.warm.cityStreaming.cityDetailedChunks.frames, {p95: 6, samples: 250});
  assert.deepEqual(report.cold.cityStreaming.cityPendingAssets.timeline.last, {timeMs: 4900, count: 2});
  assert.equal(report.warm.cityStreaming.cityPendingAssets.timeline.last.count, 0);
  assert.deepEqual(report.cold.cityRepresentation, {
    observations: 2,
    first: {timeMs: 0, detailed: 0, proxies: 6, pending: 2, represented: 6},
    last: {timeMs: 4900, detailed: 1, proxies: 5, pending: 2, represented: 6},
    minimumRepresented: 6, peakRepresented: 6, settledAtLastObservation: false, settledAtEnd: null,
  });
  assert.deepEqual(report.warm.cityRepresentation.last,
    {timeMs: 4900, detailed: 6, proxies: 0, pending: 0, represented: 6});
  assert.equal(report.warm.cityRepresentation.settledAtLastObservation, true);
  assert.equal(report.warm.cityRepresentation.settledAtEnd, null);
  delete warm.runs[0].metrics.cityProxyChunks;
  for (const point of warm.runs[0].timeline) delete point.metrics.cityProxyChunks;
  assert.throws(compare, /incomplete city representation observation/);
  for (const point of warm.runs[0].timeline) {
    delete point.metrics.cityDetailedChunks;
    delete point.metrics.cityPendingAssets;
  }
  assert.deepEqual(compare().warm.cityStreaming.cityProxyChunks, {frames: null, timeline: null});
  assert.equal(compare().warm.cityRepresentation, null);
  cold.runs[0].metrics.cityDetailedChunks.count = 3;
  assert.throws(compare, /does not cover the frame window for cityDetailedChunks/);
});

test("the recorder can change pending assets after its last city timeline point", () => {
  for (const lastTick of [7900, 7999.6]) {
    const [cold, warm, pair] = example();
    const template = cold.runs[0];
    const context = { key: "block", settings: template.settings, ready: true,
      reason: "", location: template.startLocation };
    const recorder = new PerformanceRecorder();
    recorder.start("synthetic cold", false, 5, context, 0);
    recorder.tick(context, 0);
    recorder.tick(context, 3000);
    recorder.packet("snapshot", 16, 0, 3020);
    for (let now = 3020; now <= 8000; now += 20) {
      recorder.record("frameMs", 20, now);
      recorder.record("textures", 12, now);
      recorder.record("cityDetailedChunks", 1, now);
      recorder.record("cityProxyChunks", 0, now);
      recorder.record("cityPendingAssets", now === 8000 ? 2 : 0, now);
      if (now <= lastTick && now + 20 > lastTick) recorder.tick(context, lastTick);
    }
    recorder.tick(context, 8001);
    const [capture] = recorder.runs;
    assert.equal(capture.metrics.cityPendingAssets.mean, 2 / capture.frameCount);
    cold.runs[0] = { ...capture, startedAt: template.startedAt };
    const report = compareBlockCaptures(cold, warm, pair);
    const pending = report.cold.cityStreaming.cityPendingAssets.frames;
    assert.equal(pending.p95, 0);
    assert.equal(pending.mean, 2 / 250);
    assert.equal(report.warm.cityStreaming.cityPendingAssets.frames, null);
    const city = report.cold.cityRepresentation;
    assert.equal(city.last.timeMs, Math.round(lastTick - 3000));
    assert.equal(city.last.pending, 0);
    assert.equal(city.settledAtEnd, null);
    assert.equal(city.settledAtLastObservation, true);
  }
});

test("pending asset averages distinguish measured zero from a legacy or invalid summary", () => {
  const args = example();
  const summary = { count: 250, p95: 0 };
  args[0].runs[0].metrics = { cityPendingAssets: summary };
  const frames = () => compareBlockCaptures(...args).cold.cityStreaming.cityPendingAssets.frames;
  assert.equal(frames().mean, undefined);
  summary.mean = 0;
  assert.equal(frames().mean, 0);
  for (const invalid of [-1, Infinity, null]) {
    summary.mean = invalid;
    assert.throws(frames, /invalid pending asset mean/);
  }
});

test("a timeline point without city metrics preserves the earlier city observation", () => {
  const args = example();
  const timeline = args[0].runs[0].timeline;
  for (const pending of [0, 2]) {
    Object.assign(timeline[0].metrics, {
      cityDetailedChunks: 1, cityProxyChunks: 0, cityPendingAssets: pending,
    });
    const report = compareBlockCaptures(...args).cold.cityRepresentation;
    assert.equal(report.last.pending, pending);
    assert.equal(report.settledAtLastObservation, pending === 0);
    assert.equal(report.last.timeMs, 0);
    assert.equal(report.settledAtEnd, null);
  }
});

for (const [label, change, reason] of [
  ["excursion", (_, warm) => { warm.runs[0].timeline[1].location = { chunk: [0, 0], position: [-124, 2, 17], yaw: 0 }; }, /one metre/],
  ["quality", (_, warm) => { warm.runs[0].settings.cityQuality = "low"; }, /conditions differ/],
  ["missing texture on cold load", (_, __, p) => { p.cold.texture.responseStatus = 404; }, /HTTP 200/],
  ["partial texture on warm load", (_, __, p) => { p.warm.texture.responseStatus = 206; }, /HTTP 200/],
  ["unverified legacy status", (_, __, p) => { delete p.cold.texture.responseStatus; }, /HTTP 200/],
  ["missing snapshots", (_, warm) => { warm.runs[0].snapshotHz = 0; }, /server snapshots/],
  ["missing heading", (_, warm) => { warm.runs[0].startLocation.yaw = null; }, /heading/],
  ["partial samples", (_, warm) => warm.runs[0].frameSamplesMs.pop(), /frame intervals/],
  ["same capture twice", (cold, warm) => { warm.runs = cold.runs; }, /overlap/],
  ["unknown cache", (_, __, p) => { p.warm.texture.encodedBodySize = 0; }, /opaque/],
  ["small revalidated cold texture", (_, __, p) => {
    p.cold.texture.encodedBodySize = p.warm.texture.encodedBodySize = 90;
    p.cold.texture.transferSize = 300;
  }, /cold texture body transfer/],
  ["warm revalidation", (_, __, p) => { p.warm.texture.transferSize = 300; }, /cache hit/],
  ["service worker", (_, __, p) => { p.cold.texture.workerStart = 2; }, /direct request/],
  ["earlier cached entry", (_, __, p) => { p.warm.texture.navigationStartMs = p.cold.texture.navigationStartMs; }, /new navigation/],
  ["URL aliases", (_, __, p) => { p.warm.texture.urlSha256 = "e".repeat(64); }, /URLs differ/],
  ["different textures", (_, __, p) => { p.warm.texture.sha256 = "c".repeat(64); }, /texture changed/],
]) test("reject " + label, () => {
  const args = example();
  change(...args);
  assert.throws(() => compareBlockCaptures(...args), reason);
});

test("the recorder preserves slow frames and stalls across export rounding", async () => {
  const { PerformanceRecorder } = await import("../../frontend/src/performance/measurements.ts");
  const [cold, warm, pair] = example();
  function record(archive, interval, nearSlowThreshold) {
    const original = archive.runs[0];
    const context = { key: "museum", ready: true, settings: original.settings, location: original.startLocation };
    const recorder = new PerformanceRecorder();
    recorder.start("block", false, 5, context, 0);
    recorder.tick(context, 0);
    recorder.tick(context, 3000);
    for (let tick = 1; tick <= 246; tick++) {
      const now = 3000 + tick * 20;
      recorder.record("frameMs", tick === 1 ? interval : tick === 2 ? nearSlowThreshold : 20, now);
      recorder.record("textures", 12, now);
      recorder.packet("snapshot", 32, 0, now);
      recorder.tick(context, now);
    }
    recorder.tick(context, 8001);
    archive.runs[0] = { ...recorder.runs[0], startedAt: original.startedAt };
  }
  record(cold, 99.9996, 17.1666);
  record(warm, 100.0004, 17.1668);
  assert.deepEqual(cold.runs[0].frameSamplesMs, warm.runs[0].frameSamplesMs);
  assert.equal(cold.runs[0].frameSamplesMs[0], 100);
  const result = compareBlockCaptures(cold, warm, pair);
  assert.deepEqual([result.cold.slowFrames, result.warm.slowFrames], [245, 246]);
  warm.runs[0].slowFrames = 244;
  assert.throws(() => compareBlockCaptures(cold, warm, pair), /slow frame count/);
  delete warm.runs[0].slowFrames;
  assert.equal(compareBlockCaptures(cold, warm, pair).warm.slowFrames, null);
  warm.runs[0].frameSamplesMs[1] = 17.166;
  assert.equal(compareBlockCaptures(cold, warm, pair).warm.slowFrames, 245);
  assert.deepEqual([result.cold.stalls100Ms, result.warm.stalls100Ms], [0, 1]);
  assert.deepEqual([result.cold.timeInStallsMs, result.warm.timeInStallsMs], [0, 100.0004]);
});

test("legacy intervals at the threshold leave stall count and time unknown", () => {
  const [cold, warm, pair] = example();
  cold.runs[0].frameSamplesMs[0] = 100;
  const result = compareBlockCaptures(cold, warm, pair);
  assert.equal(result.cold.stalls100Ms, null);
  assert.equal(result.cold.timeInStallsMs, null);
  assert.equal(result.cold.longestFrameMs, 100);
  assert.equal(result.cold.frameP95Ms, 20);
  assert.equal(result.warm.stalls100Ms, 0);
});

test("reject recorder counts outside the possible range after rounding", () => {
  const args = example();
  const run = args[0].runs[0];
  run.frameSamplesMs.splice(0, 3, 100.001, 100, 99.999);
  for (const count of [0, 3, 1.5, null]) {
    run.stalls = { count };
    assert.throws(() => compareBlockCaptures(...args), /stall count/);
  }
});

test("museum pavement uses the rotated and scaled first solid pavement box", async () => {
  const { museumPavement } = await import("./museum_block_capture.mjs");
  const slab = { shape: "box", position: [0.25, 0.5, -0.25], size: [0.5, 1, 0.75] };
  const road = { piece: "excavated-road", solid: true, position: [10, 0, 20], size: [8, 1, 16],
    yaw: 90, parts: [slab, { shape: "box", solid: false, size: [1, 1, 1] }] };
  assert.deepEqual(museumPavement(road), { centerX: 6, centerZ: 18, width: 4, depth: 12, yawDegrees: 90 });
  slab.solid = false;
  assert.throws(() => museumPavement(road), /pavement collider/);
});

test("museum comparison binds both stationary recordings to the installed spawn, map, build and texture", async () => {
  const { execFileSync } = await import("node:child_process");
  const { museumTarget, compareMuseumCaptures } = await import("./museum_block_capture.mjs");
  const target = museumTarget(execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", cwd: new URL("../../", import.meta.url) }).trim());
  const [cold, warm, pair] = example();
  for (const side of [pair.cold, pair.warm]) {
    side.view = "driver";
    side.revision = target.revision;
    side.texture.sha256 = target.textureSha256;
    side.texture.decodedBodySize = target.fileBytes;
  }
  // The generic comparison permits the same stationary block elsewhere on the map.
  assert.equal(compareBlockCaptures(cold, warm, pair).block, "museum");
  const compare = () => compareMuseumCaptures(cold, warm, pair, target);
  assert.throws(compare, /outside the museum station/);
  const spawnYaw = target.spawnYawDegrees * Math.PI / 180;
  for (const archive of [cold, warm]) {
    archive.runs[0].startLocation.position = [...target.position];
    archive.runs[0].startLocation.yaw = spawnYaw;
  }
  assert.equal(compare().target.spawn, "spawn-red-1");
  // A station near a pavement edge can meet the three-metre tolerance
  // while one recorded position has already crossed the edge.
  const narrowStation = { ...target, pavement: {
    centerX: target.position[0], centerZ: target.position[2],
    width: 1, depth: 8, yawDegrees: 90,
  } };
  const warmPoint = structuredClone(warm.runs[0].startLocation);
  warmPoint.position[2] += 0.75;
  warm.runs[0].timeline[1].location = warmPoint;
  assert.throws(() => compareMuseumCaptures(cold, warm, pair, narrowStation), /outside the museum pavement/);
  warm.runs[0].timeline[1].location = warm.runs[0].startLocation;
  // Both runs can agree with each other and still be the wrong view.
  for (const camera of ["GALLERY", "DEFAULT", "BIRDS_EYE"]) {
    cold.runs[0].settings.camera = warm.runs[0].settings.camera = camera;
    assert.doesNotThrow(() => compareBlockCaptures(cold, warm, pair));
    assert.throws(compare, /first-person driver view/);
  }
  cold.runs[0].settings.camera = warm.runs[0].settings.camera = "FIRST_PERSON";
  cold.runs[0].settings.editor = warm.runs[0].settings.editor = true;
  assert.throws(compare, /editor/);
  cold.runs[0].settings.editor = warm.runs[0].settings.editor = false;

  for (const archive of [cold, warm]) archive.runs[0].startLocation.position[1] += target.verticalToleranceM + 0.1;
  assert.throws(compare, /museum level/);
  for (const archive of [cold, warm]) archive.runs[0].startLocation.position[1] = target.position[1];
  for (const archive of [cold, warm]) archive.runs[0].startLocation.yaw += (target.headingToleranceDegrees + 0.1) * Math.PI / 180;
  assert.throws(compare, /faces away/);
  for (const archive of [cold, warm]) archive.runs[0].startLocation.yaw = spawnYaw;

  assert.equal(compare().verifiedCachedBodies, 0);
  pair.cold.texture.cachedBodySha256 = target.textureSha256;
  assert.equal(compare().verifiedCachedBodies, 1);
  pair.warm.texture.cachedBodySha256 = "0".repeat(64);
  assert.throws(compare, /cached texture digest differs/);
  pair.warm.texture.cachedBodySha256 = target.textureSha256;
  assert.equal(compare().verifiedCachedBodies, 2);
  const point = structuredClone(warm.runs[0].startLocation);
  for (const archive of [cold, warm]) archive.runs[0].startLocation.position[0] += target.horizontalToleranceM;
  point.position[0] += target.horizontalToleranceM + 0.5;
  warm.runs[0].timeline[1].location = point;
  assert.throws(compare, /outside the museum station/);
  warm.runs[0].timeline[1].location = warm.runs[0].startLocation;
  cold.runs[0].settings.map = warm.runs[0].settings.map = "other-district";
  assert.throws(compare, /capture map/);
  cold.runs[0].settings.map = warm.runs[0].settings.map = target.map;
  pair.warm.texture.decodedBodySize--;
  assert.throws(compare, /response size/);
  pair.warm.texture.decodedBodySize = target.fileBytes;
  delete pair.cold.texture.cachedBodySha256;
  delete pair.warm.texture.cachedBodySha256;
  pair.warm.texture.sha256 = pair.cold.texture.sha256 = "0".repeat(64);
  assert.throws(compare, /terrain texture digest/);
  pair.cold.texture.sha256 = pair.warm.texture.sha256 = target.textureSha256;
  pair.warm.revision = pair.cold.revision = "0".repeat(40);
  assert.throws(compare, /capture build/);
});

test("equal stall counts and p99 can conceal a much longer freeze", () => {
  const [cold,warm,pair]=example();
  for (const [archive,ms] of [[cold,500.0004],[warm,120.0004]]) {
    const run=archive.runs[0];
    run.frameSamplesMs[0]=Math.round(ms);
    run.stalls={count:1,longestFrameMs:ms,timeInStallsMs:ms};
  }
  const report=compareBlockCaptures(cold,warm,pair);
  assert.equal(report.cold.frameP99Ms,report.warm.frameP99Ms);
  assert.equal(report.cold.stalls100Ms,report.warm.stalls100Ms);
  assert.equal(report.cold.longestFrameMs,500.0004);
  assert.equal(report.warm.timeInStallsMs,120.0004);
  for (const field of ["timeInStallsMs","longestFrameMs"]) {
    const invalid=structuredClone(cold);
    invalid.runs[0].stalls[field]+=1;
    assert.throws(()=>compareBlockCaptures(invalid,warm,pair),/inconsistent/);
  }
});

test("time each texture request from resource start independently of page startup", () => {
  const args = example();
  const {cold,warm} = args[2];
  cold.texture.resourceStartMs = cold.texture.responseEndMs - 42.5;
  warm.texture.resourceStartMs = warm.texture.responseEndMs;
  const report = compareBlockCaptures(...args);
  assert.equal(report.cold.resourceDurationMs,42.5);
  assert.equal(report.warm.resourceDurationMs,0);
  delete cold.texture.resourceStartMs;
  assert.equal(compareBlockCaptures(...args).cold.resourceDurationMs,null);
  for (const value of [null,NaN,cold.texture.navigationStartMs-1,cold.texture.responseEndMs+1]) {
    cold.texture.resourceStartMs = value;
    assert.throws(()=>compareBlockCaptures(...args),/resource start/);
  }
});

test("receipt uses the resource entry's start and end in the navigation clock", async t => {
  const {textureTimingReceipt} = await import("./texture_timing_receipt.mjs");
  const location = new URL("https://example.invalid/museum");
  t.mock.method(performance,"getEntriesByName",(url,kind)=>{
    assert.equal(url,new URL("/terrain.webp",location).href);
    assert.equal(kind,"resource");
    return [{responseStatus:200,workerStart:0,encodedBodySize:128,decodedBodySize:128,
      transferSize:428,startTime:1200,responseEnd:1242.5}];
  });
  const previous=Object.getOwnPropertyDescriptor(globalThis,"location");
  Object.defineProperty(globalThis,"location",{value:location,configurable:true});
  t.after(()=>previous ? Object.defineProperty(globalThis,"location",previous) : Reflect.deleteProperty(globalThis,"location"));
  const receipt = await textureTimingReceipt("/terrain.webp","b".repeat(64));
  assert.equal(receipt.resourceStartMs-receipt.navigationStartMs,1200);
  assert.equal(receipt.responseEndMs-receipt.resourceStartMs,42.5);
});

test("regional captures bind the room and effective document on both visits", () => {
  const [cold, warm, pair] = example();
  for (const archive of [cold, warm]) archive.runs[0].settings.map = "binational_practice";
  const compare = () => compareBlockCaptures(cold, warm, pair);
  assert.throws(compare, /room evidence/);
  const room = { regional_world_id: 15, main_world_id: 8, current_world_id: 15,
    map: "binational_practice", documentSha256: "c".repeat(64) };
  pair.cold.room = room;
  assert.throws(compare, /room evidence/);
  pair.warm.room = { ...room };
  assert.deepEqual(compare().room, room);
  for (const field of ["regional_world_id", "main_world_id", "current_world_id", "documentSha256"]) {
    pair.warm.room = { ...room, [field]: field === "documentSha256" ? "0".repeat(64) : 20 };
    assert.throws(compare, /room evidence differs/);
  }
  for (const patch of [{current_world_id:null}, {documentSha256:"unmeasured"}, {map:"mini_san_diego"}]) {
    pair.cold.room = pair.warm.room = { ...room, ...patch };
    assert.throws(compare, /room evidence/);
  }
});

test("resource counts between timeline samples survive the cold/warm comparison", async () => {
  const { PerformanceRecorder } = await import("../../frontend/src/performance/measurements.ts");
  const [cold, warm, pair] = example();
  for (const [archive, textureBurst] of [[cold, 21], [warm, 0]]) {
    const { startedAt, settings, startLocation } = archive.runs[0];
    const context = { key: "synthetic-block", ready: true, settings, location: startLocation };
    const recorder = new PerformanceRecorder();
    recorder.start("block", false, 5, context, 0);
    recorder.tick(context, 0);
    recorder.tick(context, 3000);
    for (let frame = 1; frame <= 250; frame++) {
      const now = 3000 + frame * 20;
      recorder.record("frameMs", 20, now);
      recorder.record("cpuSubmitMs", textureBurst ? 6.125 : 1.25, now);
      recorder.record("textures", frame % 5 === 1 ? textureBurst : 0, now);
      recorder.record("geometries", textureBurst && frame % 25 === 1 ? 13 : 3, now);
      recorder.packet("snapshot", 32, 0, now);
      recorder.tick(context, now);
    }
    archive.runs[0] = { ...recorder.runs[0], startedAt };
  }

  const { cold: a, warm: b } = compareBlockCaptures(cold, warm, pair);
  assert.equal(a.frameP95Ms, b.frameP95Ms);
  assert.deepEqual(a.cpuSubmitMs, { mean: 6.125, p50: 6.125, p95: 6.125,
    p99: 6.125, stddev: 0, samples: 250 });
  assert.deepEqual(b.cpuSubmitMs, { mean: 1.25, p50: 1.25, p95: 1.25,
    p99: 1.25, stddev: 0, samples: 250 });
  assert.deepEqual([a.peakSampledTextures, b.peakSampledTextures], [0, 0]);
  assert.deepEqual([a.texturesP95, b.texturesP95], [21, 0]);
  assert.deepEqual([a.geometriesP95, b.geometriesP95], [3, 3]);
  assert.deepEqual([a.geometriesP99, b.geometriesP99], [13, 3]);
  assert.deepEqual([a.texturesP99, b.texturesP99], [21, 0]);
  assert.deepEqual(a.sampledResources.geometries, {
    observations: 50, first: { timeMs: 100, count: 3 }, last: { timeMs: 5000, count: 3 },
    peak: 3, netChange: 0, sampledIncreases: 0, sampledDecreases: 0,
  });
  assert.deepEqual(a.rendererSamples,
    { drawCalls: null, triangles: null, textures: 250, geometries: 250 });
  const boundary = structuredClone(warm);
  boundary.runs[0].metrics.geometries.p99 = 2;
  assert.throws(() => compareBlockCaptures(cold, boundary, pair), /invalid renderer p99 for geometries/);
  delete boundary.runs[0].metrics.geometries.p99;
  assert.equal(compareBlockCaptures(cold, boundary, pair).warm.geometriesP99, null);
  boundary.runs[0].metrics.textures.count--;
  assert.equal(compareBlockCaptures(cold, boundary, pair).warm.rendererSamples.textures, 249);
  boundary.runs[0].metrics.textures.count = 25;
  assert.throws(() => compareBlockCaptures(cold, boundary, pair), /does not cover the frame window/);
  delete warm.runs[0].metrics;
  const legacy = compareBlockCaptures(cold, warm, pair).warm;
  assert.equal(legacy.cpuSubmitMs, null);
  assert.equal(legacy.texturesP95, null);
  assert.equal(legacy.geometriesP95, null);
  assert.equal(legacy.geometriesP99, null);
  assert.deepEqual(legacy.rendererSamples,
    { drawCalls: null, triangles: null, textures: null, geometries: null });
});

test("regional texture comparisons verify each available cache-body digest", () => {
  const [cold, warm, pair] = example();
  for (const archive of [cold, warm]) archive.runs[0].settings.map = "binational_practice";
  for (const visit of [pair.cold, pair.warm]) visit.room = {
    map:"binational_practice", regional_world_id:15, main_world_id:8, current_world_id:15,
    documentSha256:"c".repeat(64),
  };
  const compare = () => compareBlockCaptures(cold, warm, pair);
  for (const visit of [pair.cold, pair.warm]) {
    visit.texture.cachedBodySha256 = "0".repeat(64);
    assert.throws(compare, /cached texture digest differs/);
    delete visit.texture.cachedBodySha256;
  }
  assert.equal(compare().verifiedCachedBodies, 0);
  pair.warm.texture.cachedBodySha256 = pair.warm.texture.sha256;
  const warmOnly = compare();
  assert.deepEqual([warmOnly.cold.cachedBodyVerified, warmOnly.warm.cachedBodyVerified], [false, true]);
  assert.equal(warmOnly.verifiedCachedBodies, 1);
  pair.cold.texture.cachedBodySha256 = pair.cold.texture.sha256;
  assert.equal(compare().verifiedCachedBodies, 2);
});

test("equal texture peaks distinguish a transient rise from an elevated last observation", () => {
  const [cold, warm, pair] = example();
  for (const [archive, last] of [[cold, 12], [warm, 20]]) {
    const run = archive.runs[0];
    run.timeline = [
      { timeMs: 0, metrics: {} },
      { timeMs: 100, metrics: { textures: 12 } },
      { timeMs: 2500, metrics: { textures: 20, geometries: 0 } },
      { timeMs: 4900, metrics: { textures: last } },
    ].map(point => ({ ...point, location: run.startLocation }));
  }
  const report = compareBlockCaptures(cold, warm, pair);
  assert.equal(report.cold.peakSampledTextures, report.warm.peakSampledTextures);
  assert.equal(report.cold.frameP95Ms, report.warm.frameP95Ms);
  assert.deepEqual(report.cold.sampledResources.textures, {
    observations: 3, first: { timeMs: 100, count: 12 }, last: { timeMs: 4900, count: 12 },
    peak: 20, netChange: 0, sampledIncreases: 8, sampledDecreases: 8,
  });
  assert.equal(report.warm.sampledResources.textures.netChange, 8);
  cold.runs[0].timeline[3].metrics.textures = 9;
  assert.equal(compareBlockCaptures(cold, warm, pair).cold.sampledResources.textures.netChange, -3);
  assert.deepEqual(report.warm.sampledResources.geometries, {
    observations: 1, first: { timeMs: 2500, count: 0 }, last: { timeMs: 2500, count: 0 },
    peak: 0, netChange: null, sampledIncreases: null, sampledDecreases: null,
  });
  delete warm.runs[0].timeline[2].metrics.geometries;
  assert.equal(compareBlockCaptures(cold, warm, pair).warm.sampledResources.geometries, null);
});

test("equal peaks and endpoints can hide repeated texture count changes", () => {
  const [cold, warm, pair] = example();
  for (const [archive, counts] of [[cold, [12,20,12,20,12]], [warm, [12,20,20,20,12]]]) {
    const run = archive.runs[0];
    run.timeline = counts.map((textures, i) => ({timeMs:i * 1000, metrics:{textures}, location:run.startLocation}));
  }
  const report = compareBlockCaptures(cold, warm, pair);
  for (const [visit, cumulative] of [[report.cold, 16], [report.warm, 8]]) {
    const sample = visit.sampledResources.textures;
    assert.equal(sample.peak, 20);
    assert.equal(sample.netChange, 0);
    assert.equal(sample.sampledIncreases, cumulative);
    assert.equal(sample.sampledDecreases, cumulative);
  }
});

test("resource observations reject invalid counts and impossible timeline ordering", () => {
  for (const badTime of [0, -1, 5001, NaN]) {
    const args = example();
    args[1].runs[0].timeline[1].timeMs = badTime;
    assert.throws(() => compareBlockCaptures(...args), /timeline time/);
  }
  const args = example();
  args[0].runs[0].timeline[0].metrics.geometries = -1;
  assert.throws(() => compareBlockCaptures(...args), /geometries/);
});


test("CPU submission requires a finite duration and full frame coverage", () => {
  const [cold, warm, pair] = example();
  const compare = () => compareBlockCaptures(cold, warm, pair);
  for (const p95 of [-1, Infinity, NaN, "1.25"]) {
    warm.runs[0].metrics = { cpuSubmitMs: { count: 250, p95 } };
    assert.throws(compare, /cpuSubmitMs/);
  }
  warm.runs[0].metrics.cpuSubmitMs = { count: 240, p95: 1.25 };
  assert.throws(compare, /does not cover the frame window/);
  warm.runs[0].metrics.cpuSubmitMs = { count: 249, p95: 0 };
  assert.deepEqual(compare().warm.cpuSubmitMs, { samples: 249, p95: 0 });
  warm.runs[0].metrics.cpuSubmitMs = { count: 250, mean: 1, p50: .75,
    p95: 1.25, p99: 2, stddev: .5 };
  assert.deepEqual(compare().warm.cpuSubmitMs,
    { samples: 250, mean: 1, p50: .75, p95: 1.25, p99: 2, stddev: .5 });
  delete warm.runs[0].metrics.cpuSubmitMs.p99;
  assert.throws(compare, /incomplete CPU submission distribution/);
  warm.runs[0].metrics.cpuSubmitMs.p99 = 1;
  assert.throws(compare, /percentiles are out of order/);
});

test("matched regional visits check vehicle pitch and roll at both recorder endpoints", () => {
  const [cold, warm, pair] = example();
  for (const archive of [cold, warm]) archive.runs[0].settings.map = "binational_practice";
  for (const visit of [pair.cold, pair.warm]) visit.room = {
    map: "binational_practice", regional_world_id: 15, main_world_id: 8, current_world_id: 15,
    documentSha256: "c".repeat(64),
  };
  const compare = () => compareBlockCaptures(cold, warm, pair);
  for (const archive of [cold, warm]) {
    archive.runs[0].settings.playerPose = { rotation: [0, 0, 0, 1] };
    archive.runs[0].settings.endPlayerPose = { rotation: [0, 0, 0, -1] };
  }
  const settings = warm.runs[0].settings;
  const halfAngle = 10 * Math.PI / 360;
  settings.playerPose.rotation = [Math.sin(halfAngle), 0, 0, Math.cos(halfAngle)];
  assert.throws(compare, /vehicle orientation/);
  settings.playerPose.rotation = [0, 0, 0, -1];
  settings.endPlayerPose.rotation = [0, 0, Math.sin(halfAngle), Math.cos(halfAngle)];
  assert.throws(compare, /vehicle orientation/);
  settings.endPlayerPose.rotation = [0, 0, 0, 0];
  assert.throws(compare, /vehicle rotation/);
  const withinTolerance = 0.9 * Math.PI / 360;
  settings.endPlayerPose.rotation = [0, 0, 2 * Math.sin(withinTolerance), 2 * Math.cos(withinTolerance)];
  assert.equal(compare().vehicleOrientationEndpoints, 4);
  delete settings.endPlayerPose;
  assert.equal(compare().vehicleOrientationEndpoints, 3);
  delete cold.runs[0].settings.playerPose;
  delete cold.runs[0].settings.endPlayerPose;
  delete settings.playerPose;
  assert.equal(compare().vehicleOrientationEndpoints, 0);
});
