import rainbow from "../../avenlab-server/src/world/palmRainbow.json" with { type: "json" };
import { strandShoreDistance } from "../src/worldBuilder/roads/strandShore.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { coastHeight } from "../src/world/regionalRelief.ts";
import { buildBackdrop, reliefSampler } from "../src/world/regionalBackdrop.ts";
import { riverDistance } from "../src/world/regionalRivers.ts";
import junction from "../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import streets from "../../avenlab-server/src/world/palmStreets.json" with { type: "json" };
import plan from "../../avenlab-server/src/world/streetGround.json" with { type: "json" };
import ib from "../../avenlab-server/src/world/ibGround.json" with { type: "json" };
import { installedStreetGroundBlocks, streetGroundBlocks } from "../src/world/streetGround.ts";
import { bindPalmInstallation, ibGroundInstallations, streetGroundInstallations } from "../src/world/regionalSurface.ts";
import { streetBlockKey, streetBlockWindow } from "../src/worldBuilder/roads/streetBlockStream.ts";

const manifest = {
  map_revision: "60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87",
  manifest_sha256: "d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f",
  collision_sha256: "3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c",
  street_ground: 1,
};
const native = { ...manifest, source: "regional_mixed", exit_5a: true, halted: false };
const extended = { ...native, ib_ground: 1 };

test("fitted ground requires a live native capability on the pinned installation", () => {
  const bound = bindPalmInstallation(manifest, { native });
  assert.ok(streetGroundInstallations.has(bound));
  assert.ok(!streetGroundInstallations.has(manifest));
  assert.equal(bindPalmInstallation(bound, { native }), bound);
  for (const change of [
    { street_ground: undefined }, { street_ground: true }, { street_ground: 2 },
    { halted: true }, { source: "other" }, { exit_5a: false },
    { manifest_sha256: "0".repeat(64) }, { collision_sha256: "0".repeat(64) },
  ]) {
    const next = bindPalmInstallation(bound, { native: { ...native, ...change } });
    assert.notEqual(next, bound);
    assert.ok(!streetGroundInstallations.has(next));
  }
  const old = bindPalmInstallation({ ...manifest, map_revision: "0".repeat(64) }, { native });
  assert.ok(!streetGroundInstallations.has(old));
});

test("IB ground follows native capability changes on the same cached map", () => {
  const forged = { ...manifest, ib_ground: 1 };
  assert.equal(installedStreetGroundBlocks(forged), undefined);
  const old = bindPalmInstallation(forged, { native });
  assert.ok(!ibGroundInstallations.has(old));
  const current = bindPalmInstallation(old, { native: extended });
  assert.notEqual(current, old);
  assert.equal(bindPalmInstallation(current, { native: extended }), current);
  assert.ok(ibGroundInstallations.has(current));
  const west = streetBlockKey(3500, 15020);
  assert.ok(installedStreetGroundBlocks(current).has(west));
  for (const ib_ground of [undefined, false, true, 0, 2]) {
    const next = bindPalmInstallation(current, { native: { ...native, ib_ground } });
    assert.notEqual(next, current);
    assert.ok(!installedStreetGroundBlocks(next).has(west));
  }
  for (const change of [{ street_ground: undefined }, { halted: true }, { collision_sha256: "0".repeat(64) }]) {
    const next = bindPalmInstallation(current, { native: { ...extended, ...change } });
    assert.equal(installedStreetGroundBlocks(next), undefined);
  }
});

test("IB and existing ground draw one owner per footprint at their exact native heights", () => {
  assert.equal(ib.unitsPerMetre, 200);
  const expected = new Map(), occupied = new Set();
  const key = (x, z) => Math.round(x) * 32768 + Math.round(z);
  for (const [patches, units] of [[plan.patches, 100], [ib.patches, 200]]) {
    for (const { x, z, rows, step } of patches) {
      assert.ok(step === 5 || step === 10);
      for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < rows[j].length; i++) {
        const h = [rows[j][i], rows[j + 1][i], rows[j][i + 1], rows[j + 1][i + 1]];
        if (h.includes(-32768)) continue;
        const u = x + i * step, v = z + j * step;
        // A new 5 m cell must not duplicate any quarter of an old 10 m one.
        for (let dx = 0; dx < step; dx += 5) for (let dz = 0; dz < step; dz += 5) {
          const cell = key(u + dx, v + dz);
          assert.ok(!occupied.has(cell), "overlapping ground at " + [u + dx, v + dz]);
          occupied.add(cell);
        }
        expected.set(key(u, v), { u, v, step, h, units });
      }
    }
  }
  const blocks = installedStreetGroundBlocks(bindPalmInstallation(manifest, { native: extended }));
  for (const [owner, block] of blocks) {
    for (const { geometry, layer, reliefGround } of block.build(true, false)) {
      assert.equal(layer, 1);
      assert.equal(reliefGround, true);
      const p = geometry.getAttribute("position"), a = geometry.index.array;
      for (let k = 0; k < a.length; k += 6) {
        const cell = key(p.getX(a[k]), p.getZ(a[k]));
        assert.ok(expected.has(cell), "unexpected or duplicate rendered quad in " + owner);
        const { u, v, step, h, units } = expected.get(cell);
        assert.equal(owner, streetBlockKey(u + step / 2, v + step / 2));
        assert.equal(a[k + 2], a[k + 3]);
        assert.equal(a[k + 1], a[k + 4]);
        for (let n = 0; n < 4; n++) {
          const id = a[k + (n === 3 ? 5 : n)];
          assert.equal(p.getX(id), Math.fround(u + (n >= 2 ? step : 0)));
          assert.equal(p.getY(id), Math.fround(h[n] / units));
          assert.equal(p.getZ(id), Math.fround(v + (n % 2 ? step : 0)));
        }
        expected.delete(cell);
      }
      geometry.dispose();
    }
  }
  assert.equal(expected.size, 0);
});

test("a western block with no street mesh keeps visual relief below its drivable surface", t => {
  const blocks = installedStreetGroundBlocks(bindPalmInstallation(manifest, { native: extended }));
  const layers = blocks.get(streetBlockKey(3500, 15020)).build(true, false);
  assert.equal(layers.length, 1);
  const ground = layers[0].geometry;
  t.after(() => ground.dispose());
  const p = ground.getAttribute("position");
  const backdrop = buildBackdrop(3520, 15040, [layers], false);
  t.after(() => backdrop.forEach(l => l.geometry.dispose()));
  const material = new MeshBasicMaterial();
  t.after(() => material.dispose());
  const meshes = [...layers, ...backdrop].map(l => new Mesh(l.geometry, material));
  const ray = new Raycaster(new Vector3(3500, 50, 15020), new Vector3(0, -1, 0));
  assert.ok(ray.intersectObjects(meshes, false)[0]?.object === meshes[0], "block hidden below relief or water");
  const relief = reliefSampler(backdrop.find(l => l.layer === 5).geometry);
  let checked = 0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    if (Math.abs(x - 3500) > 18 || Math.abs(z - 15020) > 18) continue;
    assert.ok(relief(x, z) < p.getY(i) - .11);
    checked++;
  }
  assert.ok(checked > 0);
});

test("quad diagonal, centimeter heights and all four missing-corner cases match native dirt", () => {
  const patch = { x: 10, z: 15, step: 2.5, rows: [[125, 200], [350, 400]] };
  const draw = rows => streetGroundBlocks([{ ...patch, rows }]).get("0:0").build(true, false);
  const [{ layer, reliefGround, geometry }] = draw(patch.rows);
  assert.equal(layer, 1);
  assert.equal(reliefGround, true);
  const p = geometry.getAttribute("position");
  const points = Array.from(geometry.index.array, i => [p.getX(i), p.getY(i), p.getZ(i)]);
  assert.deepEqual(points, [
    [10, 1.25, 15], [10, 3.5, 17.5], [12.5, 2, 15],
    [12.5, 2, 15], [10, 3.5, 17.5], [12.5, 4, 17.5],
  ]);
  geometry.dispose();
  for (let corner = 0; corner < 4; corner++) {
    const rows = structuredClone(patch.rows);
    rows[corner >> 1][corner & 1] = -32768;
    assert.deepEqual(draw(rows), []);
  }
});

test("each valid installed quad has one block owner and no missing corner is bridged", () => {
  const expected = new Map();
  for (const { x, z, step, rows } of plan.patches) {
    assert.ok([2.5, 5, 10].includes(step));
    for (const row of rows) {
      assert.equal(row.length, rows[0].length);
      assert.ok(row.every(Number.isInteger));
    }
    for (let r = 1; r < rows.length; r++) for (let c = 1; c < rows[r].length; c++) {
      if ([rows[r - 1][c - 1], rows[r - 1][c], rows[r][c - 1], rows[r][c]].includes(-32768)) continue;
      const key = streetBlockKey(x + (c - .5) * step, z + (r - .5) * step);
      expected.set(key, (expected.get(key) ?? 0) + 6);
    }
  }
  assert.ok(expected.size > 0);
  for (const [key, block] of streetGroundBlocks()) {
    for (const full of [true, false]) {
      const layers = block.build(full, false);
      assert.equal(layers.length, expected.has(key) ? 1 : 0);
      for (const { geometry, layer } of layers) {
        assert.equal(layer, 1);
        assert.equal(geometry.index.count, expected.get(key));
        const n = geometry.getAttribute("normal");
        for (let i = 0; i < n.count; i++) assert.ok(n.getY(i) > 0);
        geometry.dispose();
      }
    }
    expected.delete(key);
  }
  assert.equal(expected.size, 0);
});

test("teleports unload the previous ground and stationary updates reuse a single mesh", () => {
  const patches = [0, 5000].map(x => ({ x, z: 0, step: 5, rows: [[0, 0], [0, 0]] }));
  const live = new Map();
  let builds = 0, disposed = 0;
  const window = streetBlockWindow(streetGroundBlocks(patches), true, (key, [{ geometry }]) => {
    builds++;
    geometry.addEventListener("dispose", () => disposed++);
    live.set(key, geometry);
  }, key => {
    live.get(key).dispose();
    live.delete(key);
  });
  window.update(0, 0);
  window.update(1, 1);
  assert.equal(builds, 1);
  assert.equal(disposed, 0);
  window.update(5000, 0);
  assert.equal(builds, 2);
  assert.equal(disposed, 1);
  assert.equal(live.size, 1);
  window.update(10000, 0);
  assert.equal(disposed, 2);
  assert.equal(live.size, 0);
});

test("infill stays on dry land and below existing street crowns and both edges", () => {
  for (const {x,z,step,rows} of plan.patches) {
    rows.forEach((row,j) => row.forEach((cm,i) => {
      if (cm === -32768) return;
      const u=x+i*step, v=z+j*step;
      assert.ok(cm>0 && coastHeight(u,v)>0 && riverDistance(u,v)>64);
    }));
  }
  const {x,z,step,rows} = plan.patches[1];
  function dirt(u,v) {
    const a=(u-x)/step, b=(v-z)/step;
    const i=Math.floor(a), j=Math.floor(b), t=a-i, q=b-j;
    const [nw,ne]=rows[j].slice(i,i+2), [sw,se]=rows[j+1].slice(i,i+2);
    assert.ok(Math.min(nw,ne,sw,se)>0);
    return (t+q<=1 ? nw*(1-t-q)+ne*t+sw*q : se*(t+q-1)+sw*(1-t)+ne*(1-q))/100;
  }
  // The ramp diverges from the through lane. Test its outside wheel
  // path as well as the guide, across the full overlapping road width.
  const lastRampNode = rows[Math.floor((junction.stations[0][2]-z)/step)].findLastIndex(h=>h>0);
  for (let i=1;i<junction.stations.length;i++) {
    const a=junction.stations[i-1], b=junction.stations[i];
    for (let u=a[0];u<b[0] && u<x+step*lastRampNode;u+=0.5) {
      const [_,y,c,n,s,,,fall]=a.map((val,j)=>val+(b[j]-val)*(u-a[0])/(b[0]-a[0]));
      for (let v=n;v<=s;v+=0.5) {
        assert.ok(dirt(u,v) <= y-Math.abs(v-c)*fall-0.04, "Palm ramp dirt reaches pavement");
      }
    }
  }
  for (const [roads,east] of [[streets.roads,false],[streets.links,true]]) {
    for (const road of roads) for (const [s,c,y,w,g] of road.rows) {
      // The eastern end of Coronado belongs to the Exit 4 installation.
      if (east && s>=7325) continue;
      for (const d of [-w,0,w]) {
        const ground=east ? dirt(s,c+d) : dirt(c+d,s);
        assert.ok(ground < y-Math.abs(d)*g,road.name);
      }
    }
  }
});

test("IB fill stays clear of water and beneath Old Palm and the 7th Street fork", () => {
  function height(x, z) {
    for (const patch of ib.patches) {
      const { rows, step } = patch;
      const u = (x - patch.x) / step, v = (z - patch.z) / step;
      if (u < 0 || v < 0 || v > rows.length - 1 || u > rows[0].length - 1) continue;
      const i = Math.min(Math.floor(u), rows[0].length - 2);
      const j = Math.min(Math.floor(v), rows.length - 2);
      const a = u - i, b = v - j;
      const [nw, ne] = rows[j].slice(i, i + 2);
      const [sw, se] = rows[j + 1].slice(i, i + 2);
      return (a + b <= 1 ? nw*(1-a-b) + sw*b + ne*a : se*(a+b-1) + ne*(1-b) + sw*(1-a)) / ib.unitsPerMetre;
    }
  }
  for (const p of ib.patches) {
    for (const [j, row] of p.rows.entries()) for (const [i, h] of row.entries()) {
      const x = p.x + i*p.step, z = p.z + j*p.step;
      assert.ok(h >= ib.unitsPerMetre/2 && h <= 35*ib.unitsPerMetre);
      assert.ok(coastHeight(x, z) > 0 && riverDistance(x, z) > 64 && strandShoreDistance(x, z) < -20);
      if (i) assert.ok(Math.abs(h - row[i-1]) <= 105);
      if (j) assert.ok(Math.abs(h - p.rows[j-1][i]) <= 105);
    }
  }
  for (const [x,z] of [[6785,15096], [6794,15014], [6822,14887], [6870,14936]]) {
    assert.ok(Number.isFinite(height(x,z)), "dry street junction lost support");
  }
  for (const [x,z] of [[6836,14880], [6895,14928], [6980,15068], [7005,15067]]) {
    assert.equal(height(x,z), undefined, "ground crosses channel toward Green Street");
  }
  let checked = 0;
  for (const tri of [...rainbow.street, ...rainbow.deck]) {
    for (let k = 0; k < 3; k++) {
      const a = tri[k], b = tri[(k+1)%3];
      const n = Math.ceil(Math.hypot(b[0]-a[0], b[2]-a[2]) * 2);
      for (let i = 0; i < n; i++) {
        const [x,y,z] = a.map((v,j) => v + (b[j]-v)*i/n);
        const h = height(x,z);
        if (h === undefined) continue;
        assert.ok(h < y - .04, "foundation reaches deck at " + [x,z]);
        checked++;
      }
    }
  }
  assert.ok(checked > 10000);
});
