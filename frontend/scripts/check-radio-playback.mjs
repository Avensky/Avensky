// Run from frontend after preparing the approved sources or a private readback batch.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { createRequire } from "node:module";
import { createServer as createVite } from "vite";
import { assetGateway } from "../../deploy/staging-assets/gateway.mjs";
import { radioAssetPath } from "../src/assets/assetPaths.ts";
import { stagingRelease } from "./staging-release.mjs";

const { chromium } = createRequire(import.meta.url)(process.env.AVENSKY_TEST_PLAYWRIGHT);
const release = stagingRelease();
const records = JSON.parse(readFileSync(new URL("./radio-media.json", import.meta.url), "utf8"));
const batch = process.env.BATCH;
const selected = records.filter((_, i) => batch === undefined || i % 6 === Number(batch));
assert.equal(selected.length, batch === undefined ? 90 : 15);
const objects = new Map();
for (const {file, bytes, sha256} of selected) {
  assert.deepEqual(release.assets[radioAssetPath(file)], {size: bytes, sha256});
  objects.set("staging/objects/" + sha256, {file, bytes, sha256});
}

// Only the object reader is local. Exercise the deployed route, manifest,
// response headers, range validation and the real radio store in Chrome.
const requested = new Set();
let ranges = 0;
const gateway = assetGateway([release], async (key, {range}) => {
  const record = objects.get(key);
  if (!record) return new Response(null, {status: 404});
  const data = readFileSync(new URL("../public/audio/radio/" + record.file, import.meta.url));
  if (data.byteLength !== record.bytes || createHash("sha256").update(data).digest("hex") !== record.sha256) {
    throw Error("Recording differs from the manifest");
  }
  requested.add(key);
  if (!range) return new Response(data, {headers: {"Content-Length": String(data.length)}});
  const [start, end] = range.slice(6).split("-").map(Number);
  ranges++;
  return new Response(data.subarray(start, end + 1), {status: 206, headers: {
    "Content-Length": String(end - start + 1), "Content-Range": "bytes " + start + "-" + end + "/" + data.length,
  }});
});
const vite = await createVite({
  mode: "staging", server: {middlewareMode: true, hmr: false, ws: false},
  appType: "custom", logLevel: "error",
  define: {"import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999")},
});
// Load the packed release through the same Vite HTML transform as the app.
const html = await vite.transformIndexHtml("/radio-smoke.html", "<!doctype html><html><head><title>Radio</title></head><body></body></html>");
const server = createServer((req, res) => {
  if (req.url === "/") {
    res.writeHead(200, {"Content-Type": "text/html"});
    return res.end(html);
  }
  if (req.url.startsWith("/__staging-assets/")) return gateway.emit("request", req, res);
  vite.middlewares(req, res);
});
let browser;
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  browser = await chromium.launch({executablePath: process.env.AVENSKY_TEST_CHROMIUM,
    args: ["--autoplay-policy=no-user-gesture-required"]});
  const page = await browser.newPage();
  page.on("pageerror", e => console.error(e.message));
  await page.goto("http://127.0.0.1:" + server.address().port + "/");
  const result = await page.evaluate(async ({id, files}) => {
    let audio;
    // The player owns an unattached Audio element.
    const NativeAudio = window.Audio;
    window.Audio = function(...args) {
      const element = new NativeAudio(...args);
      element.addEventListener("play", () => {audio = element;});
      return element;
    };
    const { assetReleaseId } = await import("/src/assets/runtimeAssets.ts");
    if (assetReleaseId !== id) throw Error("Player did not receive the staging asset release");
    const api = await import("/src/store/radio/radioStore.ts");
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    const seeked = new Set();
    const context = new AudioContext();
    await context.resume();
    const meter = context.createAnalyser();
    const samples = new Float32Array(meter.fftSize);
    let connected;
    const hasSignal = async () => {
      if (connected !== audio) {
        context.createMediaElementSource(audio).connect(meter);
        meter.connect(context.destination);
        connected = audio;
      }
      for (let i = 0; i < 35; i++) {
        await sleep(40);
        meter.getFloatTimeDomainData(samples);
        if (samples.some(v => Math.abs(v) > 0.0001)) return true;
      }
      return false;
    };
    let played = 0, signal = 0;
    for (const file of files) {
      const station = api.fullCollections.find(s => s.tracks.some(t => t.file === file));
      const track = station?.tracks.find(t => t.file === file);
      if (!track) throw Error("Unassigned track " + file);
      await api.tuneRadioStation(station.id, track.id);
      const state = api.useRadioStore.getState();
      const path = "/__staging-assets/" + id + "/models/radio/" + file + ".bin";
      if (!state.playing || state.credits?.id !== track.id || !audio || new URL(audio.currentSrc).pathname !== path) {
        throw Error("Playback failed for " + file + " " + (audio?.error?.message || state.message));
      }
      if (audio.muted || audio.volume <= 0 || state.stationId !== station.id || state.previews !== "idle") {
        throw Error("Full track requested previews or did not reach the mixer");
      }
      const format = file.split(".").pop();
      const start = audio.currentTime;
      for (let i = 0; i < 100 && audio.currentTime <= start; ++i) await sleep(25);
      if (!(audio.currentTime > start && Number.isFinite(audio.duration) && audio.duration > 0)) {
        throw Error("Media clock stalled for " + file);
      }
      // Some masters begin in silence. Verify decoded PCM here or at the midpoint.
      const heard = await hasSignal();
      if (!heard || !seeked.has(format)) {
        const midpoint = audio.duration / 2;
        audio.currentTime = midpoint;
        for (let i = 0; i < 120 && (audio.seeking || audio.currentTime <= midpoint); ++i) await sleep(25);
        if (audio.seeking || audio.currentTime <= midpoint || audio.paused) throw Error("Cannot seek " + file);
        seeked.add(format);
      }
      if (!heard && !await hasSignal()) throw Error("No decoded signal for " + file);
      signal++;
      played++;
    }
    if (performance.getEntriesByType("resource").some(r => r.name.includes("/store/radio/previews.json"))) {
      throw Error("Full-track playback fetched preview metadata");
    }
    if (!await api.ensureRadioPreviews()) throw Error("Cannot load mixed programming");
    // A normal station must still resolve every file to the same player and route.
    for (const file of files) {
      const station = api.radioStations.find(s => s.tracks.some(t => t.file === file));
      const track = station?.tracks.find(t => t.file === file);
      if (!track) throw Error("Missing from station rotation " + file);
      await api.tuneRadioStation(station.id, track.id);
      const state = api.useRadioStore.getState();
      if (!state.playing || state.credits?.id !== track.id || state.previews !== "ready" ||
          !audio.currentSrc.endsWith("/models/radio/" + file + ".bin")) throw Error("Station failed " + file);
    }
    await api.setRadioPower(false);
    await context.close();
    if (!audio.paused) throw Error("Power off failed");
    return {played, signal, broadcast: files.length, seeked: [...seeked].sort()};
  }, {id: release.id, files: selected.map(row => row.file)});
  assert.equal(result.played, selected.length);
  assert.equal(result.signal, selected.length);
  assert.equal(requested.size, selected.length);
  assert.ok(ranges > 0);
  console.log(JSON.stringify({...result, ranges, release: release.id, browser: browser.version()}));
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
  await vite.close();
}
