// Compare two stationary captures from the built-in Performance recorder.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { summarize } from "../../frontend/src/performance/measurements.ts";

function readRun(archive, id) {
  assert.equal(archive?.schemaVersion, 1, "expected a Performance JSON export");
  assert.ok(Number.isSafeInteger(id) && id > 0 && Array.isArray(archive.runs), "missing run ID or runs");
  const matches = archive.runs.filter(run => run.id === id);
  assert.equal(matches.length, 1, "run ID must select exactly one capture");
  const run = matches[0];
  assert.ok(!run.stoppedEarly && Number.isFinite(run.durationMs) && run.durationMs >= 5000, "incomplete capture");
  assert.ok(run.frameCount >= 30 && run.frameSamplesMs?.length === run.frameCount &&
    run.frameSamplesMs.every(ms => Number.isFinite(ms) && ms > 0), "missing raw frame intervals");
  assert.ok(Number.isFinite(run.snapshotHz) && run.snapshotHz > 0, "missing server snapshots");
  assert.ok(run.timeline?.length >= 2, "missing block observations");
  let previousTimeMs = -1;
  for (const { timeMs } of run.timeline) {
    assert.ok(Number.isSafeInteger(timeMs) && timeMs > previousTimeMs && timeMs <= Math.round(run.durationMs),
      "timeline times must increase within the recording");
    previousTimeMs = timeMs;
  }
  return run;
}

function renderSettings(run) {
  const settings = { ...run.settings };
  // The recorder appends these observations to the actual experiment settings.
  for (const key of ["alignment", "playerPose", "endPlayerPose", "playerResources", "endPlayerResources"])
    delete settings[key];
  // IDs change on a new connection. Vehicle types and population still matter.
  assert.ok(Array.isArray(settings.roster) && settings.roster.length === 1, "use one stationary vehicle");
  settings.roster = settings.roster.map(([, model]) => model);
  for (const key of ["map", "camera", "cityQuality", "viewport", "devicePixelRatio", "userAgent", "sky"])
    assert.ok(settings[key] !== undefined && settings[key] !== null, "missing setting " + key);
  return settings;
}

function stationary(run, origin) {
  for (const location of [run.startLocation, ...run.timeline.map(p => p.location), run.endLocation]) {
    assert.ok(location?.position?.length === 3 && location.position.every(Number.isFinite), "missing player position");
    assert.deepEqual(location.chunk, origin.chunk, "capture left its chunk");
    assert.ok(Math.hypot(...location.position.map((v, i) => v - origin.position[i])) <= 1,
      "capture moved more than one metre from the reference");
    assert.ok(Number.isFinite(location.yaw), "missing heading");
    const angle = location.yaw - origin.yaw;
    assert.ok(Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) <= Math.PI / 180, "heading changed");
  }
}

// Location samples export heading only. At the two recording endpoints the
// recorder also keeps the vehicle quaternion, including pitch and roll.
function checkVehicleOrientations(cold, warm) {
  let reference;
  let observations = 0;
  for (const { settings } of [cold, warm]) {
    for (const pose of [settings.playerPose, settings.endPlayerPose]) {
      if (pose == null) continue;
      const q = pose.rotation;
      assert.ok(Array.isArray(q) && q.length === 4 && q.every(Number.isFinite),
        "invalid recorded vehicle rotation");
      const norm = Math.hypot(...q);
      assert.ok(Number.isFinite(norm) && norm > 0, "invalid recorded vehicle rotation");
      const unit = q.map(component => component / norm);
      reference ??= unit;
      // q and -q describe the same orientation. Use the existing one-degree
      // heading tolerance for the shortest three-dimensional rotation.
      const dot = unit.reduce((sum, component, i) => sum + component * reference[i], 0);
      assert.ok(Math.abs(dot) + Number.EPSILON >= Math.cos(Math.PI / 360),
        "vehicle orientation changed between capture endpoints");
      observations++;
    }
  }
  return observations;
}

function textureReceipt(texture, warm, startedAt) {
  assert.ok(Number.isFinite(texture?.navigationStartMs) && Number.isFinite(texture?.responseEndMs) &&
    texture.navigationStartMs <= texture.responseEndMs && texture.responseEndMs <= Date.parse(startedAt),
    "texture response must precede this recording in its navigation");
  assert.equal(texture.responseStatus, 200, "expected HTTP 200 for the complete texture");
  assert.match(texture.urlSha256, /^[a-f0-9]{64}$/, "missing request URL digest");
  assert.ok(texture?.sameOrigin === true && texture.workerStart === 0, "texture timing needs a same-origin direct request");
  for (const key of ["encodedBodySize", "transferSize"])
    assert.ok(Number.isSafeInteger(texture[key]) && texture[key] >= 0, "missing texture byte count");
  assert.ok(texture.encodedBodySize > 0, "empty or opaque resource timing");
  if (texture.decodedBodySize !== undefined)
    assert.ok(Number.isSafeInteger(texture.decodedBodySize) && texture.decodedBodySize > 0,
      "invalid decoded texture response size");
  // Resource Timing reports 300 for a validated cache entry, even for a tiny body.
  assert.ok(warm ? texture.transferSize === 0 : texture.transferSize === texture.encodedBodySize + 300,
    warm ? "warm texture transfer was not a cache hit" : "cold texture body transfer unconfirmed");
  assert.match(texture.sha256, /^[a-f0-9]{64}$/, "use the content digest of the selected asset");
  const cachedBodyVerified = texture.cachedBodySha256 !== undefined;
  if (cachedBodyVerified) assert.equal(texture.cachedBodySha256, texture.sha256,
    "cached texture digest differs from the selected asset");
  // Older receipts identify navigation start only. The page may have waited
  // before requesting the texture, so that timestamp cannot time its fetch.
  const start = texture.resourceStartMs;
  if (start !== undefined) assert.ok(Number.isFinite(start) && start >= texture.navigationStartMs &&
    start <= texture.responseEndMs, "texture resource start falls outside its navigation or response");
  return { cachedBodyVerified, encodedBodyBytes: texture.encodedBodySize,
    decodedBodyBytes: texture.decodedBodySize ?? null, transferBytes: texture.transferSize,
    resourceDurationMs: start === undefined ? null : texture.responseEndMs - start };
}

function thresholdCount(intervals, threshold, count, label) {
  // Both recorder thresholds fall inside a single 0.001 ms export bin.
  const boundaryMs = Number(threshold.toFixed(3));
  const definite = intervals.filter(ms => ms > boundaryMs).length;
  const boundary = intervals.filter(ms => ms === boundaryMs).length;
  if (count === undefined) return boundary ? null : definite;
  assert.ok(Number.isSafeInteger(count) && count >= definite && count <= definite + boundary,
    "recorder " + label + " count is inconsistent with frame intervals");
  return count;
}

function sampledResourceCounts(timeline, metric) {
  const samples = [];
  for (const { timeMs, metrics } of timeline) {
    const count = metrics?.[metric];
    if (count === undefined) continue;
    assert.ok(Number.isSafeInteger(count) && count >= 0, "invalid timeline resource count for " + metric);
    samples.push({ timeMs, count });
  }
  if (!samples.length) return null;
  const first = samples[0], last = samples.at(-1);
  // These are differences between observations. A release and allocation
  // within the same sampling interval can cancel each other.
  let increases = 0, decreases = 0;
  for (let i = 1; i < samples.length; i++) {
    const change = samples[i].count - samples[i - 1].count;
    increases += Math.max(change, 0);
    decreases += Math.max(-change, 0);
  }
  assert.ok(Number.isSafeInteger(increases) && Number.isSafeInteger(decreases),
    "sampled count changes exceed integer precision for " + metric);
  return { observations: samples.length, first, last, peak: Math.max(...samples.map(sample => sample.count)),
    sampledIncreases: samples.length > 1 ? increases : null,
    sampledDecreases: samples.length > 1 ? decreases : null,
    netChange: samples.length > 1 ? last.count - first.count : null };
}

function cityRepresentationTimeline(timeline) {
  const samples = [];
  const keys = ["cityDetailedChunks", "cityProxyChunks", "cityPendingAssets"];
  for (const { timeMs, metrics } of timeline) {
    const values = keys.map(key => metrics?.[key]);
    if (values.every(value => value === undefined)) continue;
    assert.ok(values.every(value => Number.isSafeInteger(value) && value >= 0),
      "incomplete city representation observation");
    const [detailed, proxies, pending] = values;
    const represented = detailed + proxies;
    assert.ok(Number.isSafeInteger(represented), "invalid represented city chunk count");
    samples.push({ timeMs, detailed, proxies, pending, represented });
  }
  if (!samples.length) return null;
  return { observations: samples.length, first: samples[0], last: samples.at(-1),
    minimumRepresented: Math.min(...samples.map(sample => sample.represented)),
    peakRepresented: Math.max(...samples.map(sample => sample.represented)),
    settledAtLastObservation: samples.at(-1).pending === 0,
    // Schema v1 exports periodic, rounded timestamps and no terminal city sample.
    settledAtEnd: null };
}

function costs(run) {
  const frames = summarize(run.frameSamplesMs);
  const sampledResources = {
    textures: sampledResourceCounts(run.timeline, "textures"),
    geometries: sampledResourceCounts(run.timeline, "geometries"),
  };
  assert.ok(sampledResources.textures, "missing renderer texture counts");
  const stalls100Ms = thresholdCount(run.frameSamplesMs, 100,
    run.stalls === undefined ? undefined : run.stalls?.count ?? null, "stall");
  const slowFrames = thresholdCount(run.frameSamplesMs, 1000 / 60 + 0.5, run.slowFrames, "slow frame");
  const longest = run.frameSamplesMs.reduce((max, ms) => Math.max(max, ms), 0);
  let timeInStallsMs = null;
  if (stalls100Ms !== null) {
    // The count identifies how many rounded 100 ms frames actually qualified.
    const above = run.frameSamplesMs.filter(ms => ms > 100);
    timeInStallsMs = above.reduce((sum, ms) => sum + ms, 0) + 100 * (stalls100Ms - above.length);
  }
  // Exports round each interval to 0.001 ms. Prefer the recorder's unrounded
  // totals after checking them within the corresponding rounding error.
  const longestFrameMs = run.stalls?.longestFrameMs ?? longest;
  assert.ok(Number.isFinite(longestFrameMs) && Math.abs(longestFrameMs - longest) <= .000500001,
    "recorder longest frame is inconsistent with frame intervals");
  if (run.stalls?.timeInStallsMs !== undefined) {
    const total = run.stalls.timeInStallsMs;
    assert.ok(Number.isFinite(total) && total >= 0 &&
      Math.abs(total - timeInStallsMs) <= stalls100Ms * .000500001,
      "recorder time in stalls is inconsistent with frame intervals");
    timeInStallsMs = total;
  }
  function rendererSummary(metric) {
    const summary = run.metrics?.[metric];
    if (summary === undefined) return null;
    const validP95 = metric === "cpuSubmitMs" ? Number.isFinite : Number.isSafeInteger;
    assert.ok(Number.isSafeInteger(summary?.count) && summary.count > 0 &&
      validP95(summary.p95) && summary.p95 >= 0, "invalid renderer summary for " + metric);
    // The render probe records these once per rendered frame. A capture can
    // begin or end between the before/after hooks, so tolerate one boundary
    // sample but reject a partial summary that would make the percentile look
    // representative of the complete frame window.
    assert.ok(Math.abs(summary.count - run.frameCount) <= 1,
      "renderer summary does not cover the frame window for " + metric);
    const compact = { p95: summary.p95, samples: summary.count };
    if (metric === "cityPendingAssets" && summary.mean !== undefined) {
      assert.ok(Number.isFinite(summary.mean) && summary.mean >= 0, "invalid pending asset mean");
      return { ...compact, mean: summary.mean };
    }
    if ((metric === "textures" || metric === "geometries") && summary.p99 !== undefined) {
      assert.ok(Number.isSafeInteger(summary.p99) && summary.p99 >= summary.p95,
        "invalid renderer p99 for " + metric);
      return { ...compact, p99: summary.p99 };
    }
    if (metric !== "cpuSubmitMs") return compact;
    const distributionKeys = ["mean", "p50", "p99", "stddev"];
    const supplied = distributionKeys.filter(key => summary[key] !== undefined);
    // Preserve old recorder exports that only carried p95. Current exports
    // must be all-or-nothing so a partial distribution cannot look measured.
    if (!supplied.length) return compact;
    assert.equal(supplied.length, distributionKeys.length,
      "incomplete CPU submission distribution");
    for (const key of distributionKeys)
      assert.ok(Number.isFinite(summary[key]) && summary[key] >= 0,
        "invalid CPU submission distribution " + key);
    assert.ok(summary.p50 <= summary.p95 && summary.p95 <= summary.p99,
      "CPU submission percentiles are out of order");
    return { mean: summary.mean, p50: summary.p50, p95: summary.p95,
      p99: summary.p99, stddev: summary.stddev, samples: summary.count };
  }
  const renderer = Object.fromEntries(["drawCalls", "triangles", "textures", "geometries"]
    .map(metric => [metric, rendererSummary(metric)]));
  // The same render probe samples city representation and preparation counts.
  // Keep each distribution separate: their percentiles can occur on different frames.
  const cityStreaming = Object.fromEntries(["cityDetailedChunks", "cityProxyChunks", "cityPendingAssets"]
    .map(metric => [metric, { frames: rendererSummary(metric), timeline: sampledResourceCounts(run.timeline, metric) }]));
  return { frames: frames.count, slowFrames, frameMeanMs: frames.mean, frameP50Ms: frames.p50,
    frameP95Ms: frames.p95, frameP99Ms: frames.p99, frameStddevMs: frames.stddev,
    cpuSubmitMs: rendererSummary("cpuSubmitMs"),
    drawCallsP95: renderer.drawCalls?.p95 ?? null, trianglesP95: renderer.triangles?.p95 ?? null,
    texturesP95: renderer.textures?.p95 ?? null, geometriesP95: renderer.geometries?.p95 ?? null,
    texturesP99: renderer.textures?.p99 ?? null, geometriesP99: renderer.geometries?.p99 ?? null,
    rendererSamples: Object.fromEntries(Object.entries(renderer).map(([metric, summary]) =>
      [metric, summary?.samples ?? null])),
    stalls100Ms, timeInStallsMs, longestFrameMs, peakSampledTextures: sampledResources.textures.peak, sampledResources,
    cityStreaming, cityRepresentation: cityRepresentationTimeline(run.timeline) };
}

function regionalRoomEvidence(room, map) {
  assert.ok(room?.map === map, "room evidence must identify the recorded map");
  const { regional_world_id, main_world_id, current_world_id, documentSha256 } = room;
  for (const id of [regional_world_id, main_world_id, current_world_id])
    assert.ok(Number.isSafeInteger(id) && id > 0, "room evidence needs numeric world IDs");
  assert.match(documentSha256 ?? "", /^[a-f0-9]{64}$/, "room evidence needs the effective document digest");
  return { regional_world_id, main_world_id, current_world_id, map, documentSha256 };
}

export function compareBlockCaptures(coldExport, warmExport, pair) {
  const cold = readRun(coldExport, pair.cold.runId), warm = readRun(warmExport, pair.warm.runId);
  assert.match(pair.cold.revision, /^[a-f0-9]{40}$/, "missing exact commit");
  assert.equal(pair.cold.revision, pair.warm.revision, "build revisions differ");
  for (const key of ["block", "device", "view", "weather"]) {
    assert.ok(typeof pair.cold[key] === "string" && pair.cold[key].trim(), "missing " + key);
    assert.equal(pair.warm[key], pair.cold[key], key + " differs");
  }
  assert.ok(Date.parse(warm.startedAt) >= Date.parse(cold.startedAt) + cold.durationMs, "captures overlap or are reversed");
  assert.deepEqual(renderSettings(cold), renderSettings(warm), "render conditions differ");
  const map = cold.settings.map;
  let room;
  if (map === "binational_practice") {
    room = regionalRoomEvidence(pair.cold.room, map);
    assert.deepEqual(regionalRoomEvidence(pair.warm.room, map), room, "room evidence differs between visits");
  }
  assert.equal(cold.durationMs, warm.durationMs, "capture lengths differ");
  assert.ok(cold.startLocation?.chunk?.length === 2 && cold.startLocation.chunk.every(Number.isInteger), "unknown chunk");
  stationary(cold, cold.startLocation);
  stationary(warm, cold.startLocation);
  const vehicleOrientationEndpoints = checkVehicleOrientations(cold, warm);
  const coldTexture = textureReceipt(pair.cold.texture, false, cold.startedAt);
  const warmTexture = textureReceipt(pair.warm.texture, true, warm.startedAt);
  assert.ok(pair.warm.texture.navigationStartMs >= Date.parse(cold.startedAt) + cold.durationMs,
    "warm run needs a new navigation after the cold capture");
  assert.equal(pair.cold.texture.urlSha256, pair.warm.texture.urlSha256, "texture request URLs differ");
  assert.equal(pair.cold.texture.sha256, pair.warm.texture.sha256, "selected texture changed");
  assert.equal(coldTexture.encodedBodyBytes, warmTexture.encodedBodyBytes, "encoded texture size changed");
  if (coldTexture.decodedBodyBytes !== null && warmTexture.decodedBodyBytes !== null)
    assert.equal(coldTexture.decodedBodyBytes, warmTexture.decodedBodyBytes, "decoded texture response size changed");
  return { revision: pair.cold.revision, map, ...(room && { room }), block: pair.cold.block, position: cold.startLocation.position,
    device: pair.cold.device, view: pair.cold.view, weather: pair.cold.weather, durationMs: cold.durationMs,
    vehicleOrientationEndpoints,
    verifiedCachedBodies: Number(coldTexture.cachedBodyVerified) + Number(warmTexture.cachedBodyVerified),
    textureSha256: pair.cold.texture.sha256, cold: { ...coldTexture, ...costs(cold) }, warm: { ...warmTexture, ...costs(warm) },
    frameWindow: "after recorder warm-up", visualQuality: "unassessed" };
}

if (import.meta.main) {
  const paths = process.argv.slice(2);
  assert.equal(paths.length, 3, "usage: node scripts/assets/block_capture_pair.mjs cold.json warm.json pair.json");
  const inputs = await Promise.all(paths.map(async path => JSON.parse(await readFile(path, "utf8"))));
  console.log(JSON.stringify(compareBlockCaptures(...inputs), null, 2));
}
