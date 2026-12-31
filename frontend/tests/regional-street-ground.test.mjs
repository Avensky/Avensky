import assert from "node:assert/strict";
import test from "node:test";
import { coastHeight } from "../src/world/regionalRelief.ts";
import { riverDistance } from "../src/world/regionalRivers.ts";
import junction from "../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import streets from "../../avenlab-server/src/world/palmStreets.json" with { type: "json" };
import plan from "../../avenlab-server/src/world/streetGround.json" with { type: "json" };
import { streetGroundBlocks } from "../src/world/streetGround.ts";
import { bindPalmInstallation, streetGroundInstallations } from "../src/world/regionalSurface.ts";
import { streetBlockKey, streetBlockWindow } from "../src/worldBuilder/roads/streetBlockStream.ts";

test("fitted ground requires a live native capability on the pinned installation", () => {
  const manifest = {
    map_revision: "60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87",
    manifest_sha256: "d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f",
    collision_sha256: "3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c",
    street_ground: 1,
  };
  const native = { ...manifest, source: "regional_mixed", exit_5a: true, halted: false };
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
