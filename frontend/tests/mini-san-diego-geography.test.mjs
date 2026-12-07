import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { ground, geo, geoGrid, waterAt, landCoverAt, geoBounds, unpackWorldCover } from "../src/worldBuilder/generation/miniSanDiegoGeo.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { reliefFor, shoreMask } from "../src/world/terrainWeather.ts";
import { breakers } from "../src/world/landscapeWeather.ts";
import { regionalLandGeometry, oceanHorizon, isRegionalWater, isRegionalLand } from "../src/world/regionalSurfaceGeometry.ts";

test("survey class bytes distinguish mangroves, herbaceous wetlands, moss and open water", () => {
  for (const high of [0, 0x60, 0xf0]) {
    assert.equal(unpackWorldCover(high | 15), 95);
    assert.equal(unpackWorldCover(high | 9), 90);
    assert.equal(unpackWorldCover(high | 10), 100);
    assert.equal(unpackWorldCover(high | 8), 80);
  }
});

function at(lon, lat, sampler) {
  const {x, z} = geo(lon, lat);
  return sampler(x, z);
}

test("the Pacific and both parts of San Diego Bay have marine water, the airport and distant ranges have measured land", () => {
  assert.equal(geoGrid.columns * geoGrid.rows, 144000);
  for (const [lon, lat] of [[-117.32,32.78], [-117.178,32.704], [-117.136,32.663]]) {
    assert(at(lon, lat, waterAt));
    assert.equal(at(lon, lat, landCoverAt), 80);
  }
  const airport = at(-117.1975, 32.733, ground);
  assert(airport > 0 && airport < 3);
  assert.equal(at(-117.1975,32.733,landCoverAt), 50);
  const soledad = at(-117.244,32.84,ground), canyon = at(-117.155,32.94,ground);
  assert(soledad > 50 && canyon > 10 && canyon < soledad);
  assert(at(-116.811,32.913,ground) > 220);
});

test("the satellite mosaic covers the survey, carries its attribution and is staged as a bundled asset", () => {
  const image = readFileSync(new URL("../src/assets/worlds/mini-san-diego-satellite.webp", import.meta.url));
  assert.equal(image.subarray(8,12).toString(), "WEBP");
  assert.equal(image.subarray(12,16).toString(), "VP8X");
  assert.equal(image.readUIntLE(24,3) + 1, 2048);
  assert.equal(image.readUIntLE(27,3) + 1, 1536);
  assert(image.includes("Contains modified Copernicus Sentinel data (2024)"));
});

test("native ground preserves carved vertices and collision triangles, welding and georeferencing tile seams", () => {
  const {west, east, south, north} = geoBounds;
  const xmid = (west+east)/2;
  const patch = (id, x0, x1) => terrainPatch(id, "Relief", [
    [[x0,4,north], [x1,4,north]], [[x0,-2,south], [x1,-2,south]]
  ], "#888888");
  const g = regionalLandGeometry([patch("sd-land-1",west,xmid), patch("sd-land-2",xmid,east)]);
  const points = g.getAttribute("position"), uvs = g.getAttribute("uv");
  assert.equal(points.count, 6);
  assert.deepEqual(Array.from(g.index.array), [0,2,1,1,2,3,1,3,4,4,3,5]);
  for (let i = 0; i < points.count; i++) {
    const u = uvs.getX(i), v = uvs.getY(i);
    assert([0,0.5,1].some(c => Math.abs(c-u)<1e-7) && [0,1].some(c => Math.abs(c-v)<1e-7));
    assert(Math.abs(points.getX(i) - (west + u*(east-west))) < 0.001);
    assert(Math.abs(points.getZ(i) - (south + v*(north-south))) < 0.001);
    assert.equal(points.getY(i), v > 0.5 ? 4 : -2);
    assert(g.getAttribute("normal").getY(i) > 0);
  }
  g.dispose();
});

test("open-water horizon follows only the contiguous western shoreline along both borders", () => {
  const {west, north, south} = geoBounds;
  const tile = (n, x, z) => ({ id:"sd-water-"+n, piece:"coastal-water-visual", position:[x,-.12,z], size:[100,.12,100], color:"#256477",yaw:0 });
  const water = [tile(1,west+50,north+50),tile(2,west+150,north+50),
    tile(3,west+450,north+50),tile(4,west+50,south-50)];
  assert(water.every(isRegionalWater));
  const extended = oceanHorizon(water);
  assert.equal(extended.length, 7);
  const end = id => extended.find(t => t.id === "sd-ocean-"+id+"-horizon");
  const edge = o => o.position[0] + o.size[0]/2;
  assert(Math.abs(edge(end("west")) - west)<1e-6);
  assert(Math.abs(edge(end("north")) - (west+200))<1e-6);
  assert(Math.abs(edge(end("south")) - (west+100))<1e-6);
  assert(end("north").position[2]+end("north").size[2]/2 <= north+1e-6);
  assert(end("south").position[2]-end("south").size[2]/2 >= south-1e-6);
  assert.deepEqual(oceanHorizon([]), []);
});

test("the installed region keeps mountain wind exposure, nearshore foam and coastal spray within their budgets", () => {
  const map = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json", import.meta.url), "utf8"));
  const relief = reliefFor(map);
  assert.equal(relief.step, 24);
  assert(relief.budget > 0);
  assert(relief.heights.size >= 55000 && relief.heights.size <= 65536);
  const mountain = relief.sample(4121,-2723,0);
  assert(mountain > 180 && mountain < 290);
  assert(relief.exposure(4121,mountain,-2723,10,0)<1);
  const { pixels, size } = shoreMask(relief,0);
  assert.equal(size, 256);
  assert(pixels.some(p => p === 255) && pixels.some(p => p === 0));
  const spray = breakers(relief,0,map.authored_layout.objects);
  assert(spray.length > 100 && spray.length <= 2048);
});

test("regional banks share the native terrain batch, keeping shoulder material at coincident seams", () => {
  const rows = [[[0, 3, 0], [8, 6, 0]], [[0, 3, 8], [8, 6, 8]]];
  const land = terrainPatch("sd-land-1", "Ground", rows, "#887766");
  const bank = terrainPatch("sd-foothills-bank--1-3", "Graded road shoulder", rows.slice().reverse(), "#887766");
  assert.ok(isRegionalLand(land));
  assert.ok(isRegionalLand(bank));
  assert.equal(isRegionalLand({...bank, id:"sd-airport-bank-lobby"}), false);
  const geometry = regionalLandGeometry([land, bank]);
  const position = geometry.getAttribute("position"), mask = geometry.getAttribute("earthwork");
  assert.equal(position.count, 8);
  assert.deepEqual(Array.from(mask.array), [0, 0, 0, 0, 1, 1, 1, 1]);
  for (let i = 0; i < 4; i++) {
    assert.equal(position.getY(i), position.getY(i + 4));
    assert.ok(geometry.getAttribute("normal").getY(i + 4) > 0);
  }
  geometry.dispose();
});

test("streamed grass retains the full brush grade and masks across survey-sector seams", async () => {
  const { regionalGrassTiles } = await import("../src/world/regionalGrass.ts");
  const { grassPatches } = await import("../src/worldBuilder/generation/grass.ts");
  const file = new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json", import.meta.url);
  const { objects } = JSON.parse(readFileSync(file, "utf8")).authored_layout;
  const expected = new Map(grassPatches(objects).map(({ item, tufts }) => [item.id, tufts]));
  assert.ok(expected.size > 0);
  const tiles = regionalGrassTiles(objects);
  assert.ok(tiles.length > 1);
  for (const tile of tiles) {
    assert.equal(tile.totalPatches, expected.size);
    assert.ok(tile.objects.length < objects.length);
  }
  const actual = tiles.flatMap(tile => grassPatches(tile.objects, tile.totalPatches));
  assert.equal(actual.length, expected.size);
  for (const { item, tufts } of actual) {
    assert.deepEqual(tufts, expected.get(item.id), item.id);
    expected.delete(item.id);
  }
  assert.equal(expected.size, 0);
});
