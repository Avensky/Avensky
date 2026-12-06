import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { parseMapText, mapExport } from "../src/worldBuilder/document/mapDocument.ts";
import { terrainIndices } from "../src/worldBuilder/document/terrainGrid.ts";
import { kitAsset } from "../src/worldBuilder/mapKit/catalog.ts";
import { geographicTreeDefinition } from "../src/worldBuilder/generation/geographicTrees.ts";
import { lakeMap } from "../src/worldBuilder/generation/lakeAster.ts";
import { checkLiveDistrict } from "../src/worldBuilder/generation/liveDistrict.ts";
import { parkPond, pondGarden } from "../src/worldBuilder/generation/parkPond.ts";
import { waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";

const assets = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/roads/map-kit-colliders.json", import.meta.url))).assets;

function trianglesOnTerrain(item) {
  const points = item.terrain.points.map(p => p.map((n, i) => item.position[i] + n * item.size[i]));
  const indices = terrainIndices(item.terrain);
  return Array.from({length: indices.length / 3}, (_, i) => indices.slice(i * 3, i * 3 + 3).map(j => points[j]));
}

// Vertical ray through actual exported deck/parapet/terrain triangles. Using
// the highest hit also exposes obstructions above the pedestrian corridor.
function topAt(triangles, x, z) {
  let top = -Infinity;
  for (const [a, b, c] of triangles) {
    const bx = b[0]-a[0], bz = b[2]-a[2], cx = c[0]-a[0], cz = c[2]-a[2];
    const det = bx*cz-bz*cx;
    if (Math.abs(det) < 1e-10) continue;
    const u = ((x-a[0])*cz-(z-a[2])*cx)/det, v = (bx*(z-a[2])-bz*(x-a[0]))/det;
    if (Math.min(u, v, 1-u-v) >= -1e-7) top = Math.max(top, a[1] + u*(b[1]-a[1]) + v*(c[1]-a[1]));
  }
  return top;
}

for (const [kind, extent, datum] of [["duck", 9, -.55], ["park", 20, -.7]]) {
  const doc = parkPond(kind);
  test(kind + " pond has a bank-to-bank walk across the native stone mesh", () => {
    const garden = pondGarden(kind);
    const bridge = garden.find(item => item.id.endsWith("-footbridge"));
    assert(bridge.solid);
    const kit = kitAsset(bridge.piece), native = assets.find(a => a.id === bridge.piece);
    assert(kit.lodFiles.length >= 3);
    assert(native.permanent && native.colliders.length);
    const stone = native.colliders.flatMap(({vertices, indices}) => {
      const points = vertices.map(p => p.map((n, i) => bridge.position[i] + n * bridge.size[i] / native.size[i]));
      return indices.map(tri => tri.map(j => points[j]));
    });
    const path = garden.filter(o => o.id.endsWith("-path")).flatMap(trianglesOnTerrain);
    const floor = [...path, ...stone];
    for (const x of [-.8, 0, .8]) {
      for (let z = -extent; z <= extent; z += .125) {
        const top = topAt(floor, x, z);
        assert(top >= .0149 && top <= .061, `walk support at ${x},${z} is ${top}`);
        if (Math.abs(z) < bridge.size[2] / 2 - .05) assert(Math.abs(top - .06) < .001);
      }
    }
    assert(topAt(stone, -1.85, 0) > .6 && topAt(stone, 1.85, 0) > .6, "two raised stone parapets");
    assert(Math.abs(topAt(stone, 0, 0) - datum) > .6);
  });

  test(kind + " pond fills the carved depression, with dry edges, scenery and road starts", () => {
    const garden = pondGarden(kind), bank = garden.find(o => o.id.endsWith("-bank"));
    const waters = garden.filter(o => o.piece === "excavated-water");
    assert(waters.every(w => !w.solid && w.parts.every(p => p.solid === false)));
    const triangles = trianglesOnTerrain(bank);
    for (const tri of triangles) {
      const [a, b, c] = tri;
      assert((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]) > 0, "upward terrain triangle");
      const vertices = [...tri, a.map((n, i) => (n+b[i]+c[i])/3)];
      for (const [x, y, z] of vertices) {
        if (y < datum-.01) assert(Math.abs(waterSurfaceAt(waters, x, z, 30) - datum) < 1e-6);
        if (Math.abs(x) >= extent-.00001 || Math.abs(z) >= extent-.00001) assert(Math.abs(y) < 1e-5, "level terrace seam");
      }
    }
    // This sample lies in open water to the side of the bridge.
    const x = kind === "duck" ? 3 : 7;
    assert(topAt(triangles, x, 0) < datum-.2);
    assert.equal(waterSurfaceAt(waters, x, 0, 0), waterSurfaceAt(waters, x, 0, 9));
    assert.equal(waterSurfaceAt(waters, 0, extent), null);
    for (const tree of garden.filter(o => o.piece.startsWith("stage-tree-"))) {
      assert(geographicTreeDefinition(tree), "real tree with public broadleaf fallback");
    }
    assert.equal(doc.base, "replace");
    assert.equal(doc.ground, false);
    assert.equal(doc.repeat, false);
    assert.deepEqual(parkPond(kind),doc);
    assert.deepEqual(parseMapText(mapExport(lakeMap(doc))).authored_layout,doc);
    assert(checkLiveDistrict(doc).bytes < 1024*1024);
    assert.equal(new Set(doc.groups.flatMap(g => g.objectIds)).size, doc.objects.length);
    assert.equal(doc.spawns.length, 2);
    const lanes = buildDrivingMap(doc.objects).lanes;
    assert.equal(lanes.length, 2);
    for (const lane of lanes) assert.equal(lane.road, kind+"-pond-access-road");
    for (const {position:[x, , z]} of doc.spawns) assert.equal(waterSurfaceAt(waters, x, z), null);
  });
}
