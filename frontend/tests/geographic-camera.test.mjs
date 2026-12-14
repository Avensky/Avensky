import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { geographicFrame } from "../src/worldBuilder/generation/geographicFrame.ts";
import { authoredSurfaceHeight } from "../src/worldBuilder/generation/authoredSurfaceHeight.ts";
import { compassStation, describeStation, readCompass } from "../src/worldBuilder/generation/geographicCamera.ts";

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const frame = read("../src/worldBuilder/generation/miniSanDiegoFrame.json");
const { objects } = read("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json").authored_layout;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} differs from ${b}`);

test("the Pacific reference plane and compass round-trip for all cardinal directions", () => {
  const input = { lon: -117.35, lat: 32.71, height: 2, pitch: -5 };
  for (const [bearing, vx, vz] of [[0, 0, -1], [90, 1, 0], [180, 0, 1], [270, -1, 0]]) {
    const station = compassStation(frame, objects, { ...input, bearing });
    near(station.eye[1], 2);
    near(station.target[0] - station.eye[0], vx * 100);
    near(station.target[2] - station.eye[2], vz * 100);
    const described = describeStation(frame, objects, station);
    for (const key of Object.keys(input)) near(described[key], input[key]);
    near(described.bearing, bearing);
  }
});

test("a shareable WGS84 camera link reconstructs clearance over the installed road deck", () => {
  const road = objects.find(o => o.id.startsWith("sd-foothills-road-") && o.parts.some(p => p.solid && Math.abs(p.rise) > .05));
  assert.ok(road);
  const box = road.parts.find(p => p.solid);
  const { latitude: lat, longitude: lon } = geographicFrame(frame).unproject(road.position[0], road.position[2]);
  const next = readCompass(new URLSearchParams({ lon, lat, bearing: 450, height: 1.6 }));
  const station = compassStation(frame, objects, next);
  const expectedTop = road.position[1] + road.size[1] * (box.position[1] + box.size[1] / 2 - box.position[0] / box.size[0] * box.rise);
  near(station.eye[1], expectedTop + 1.6);
  near(station.target[1], station.eye[1]);
  near(describeStation(frame, objects, station).bearing, 90);
});

test("authored land follows its actual triangles and water/road clearance follows the highest floor", () => {
  const base = { piece: "terrain-grid", position: [2, 10, 3], size: [20, 8, 30], yaw: 90, parts: [],
    terrain: { columns: 2, points: [[-.5, 0, -.5], [.5, 0, -.5], [-.5, 0, .5], [.5, 1, .5]] } };
  near(authoredSurfaceHeight([base], 2, 3), 10);
  near(authoredSurfaceHeight([base], 9.5, -2), 14);
  assert.equal(authoredSurfaceHeight([base], 30, 3), undefined);
  const pier = { piece: "pier", position: [2, 12, 3], size: [6, 3, 8], yaw: 90,
    parts: [{ shape: "box", position: [0, .5, 0], size: [1, 1, 1], rise: .5 }] };
  near(authoredSurfaceHeight([base, pier], 2, 1), 15.5);
});

test("a partial or invalid geographic link is diagnosed and legacy links remain available", () => {
  assert.equal(readCompass(new URLSearchParams("view=market&eye=1,2,3")), undefined);
  for (const s of ["lon=10", "lon=&lat=32&bearing=30&height=2", "lon=10&lat=32&bearing=Infinity&height=2"])
    assert.throws(() => readCompass(new URLSearchParams(s)));
  const position = { lon: -117.35, lat: 32.71, height: 2, pitch: 0, bearing: 90 };
  for (const change of [{ lon: -130 }, { lat: 33.1 }, { height: 0 }, { pitch: 90 }, { bearing: NaN }])
    assert.throws(() => compassStation(frame, objects, { ...position, ...change }));
  assert.throws(() => compassStation(frame, [], position), /No terrain/);
});

test("the geographic preview boots only on its own page when game chunks import its entry", async t => {
  const { createServer } = await import("vite");
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM('<main id="root">World Projects</main>', { url: "http://localhost/" });
  t.after(() => dom.window.close());
  t.mock.method(globalThis, "fetch", async () => ({ ok: false }));
  for (const [key, value] of Object.entries({
    document: dom.window.document, window: dom.window, location: dom.window.location,
    localStorage: dom.window.localStorage,
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  const vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)), appType: "custom", logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false },
  });
  t.after(() => vite.close());
  const entry = "/previews/geographic-city.tsx";
  await vite.ssrLoadModule(entry + "?game");
  assert.equal(document.querySelector("main").textContent, "World Projects");
  assert.equal(fetch.mock.callCount(), 0);

  const html = readFileSync(new URL("../previews/geographic-city.html", import.meta.url), "utf8");
  document.open();
  document.write(html);
  document.close();
  await vite.ssrLoadModule(entry + "?standalone");
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(fetch.mock.calls[0].arguments[0], "/world-builder/mini_san_diego_colliders.json");
  assert.match(document.querySelector("main").textContent, /installed map could not be loaded/);
});
