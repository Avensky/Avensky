import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry } from "three";
import { buildBackdrop } from "../src/world/regionalBackdrop.ts";
import { coastHeight } from "../src/world/regionalRelief.ts";

function triangle(layer, x, z, y, indexed = true) {
  const geometry = new BufferGeometry();
  // Entirely between grid points. Reading just the nearest vertex would miss it.
  const points = [x + 1, y, z + 1, x + 2, y + 1, z + 7, x + 6, y + 2, z + 2];
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(points), 3));
  if (indexed) geometry.setIndex([0, 1, 2]);
  return { layer, geometry };
}

// Read only referenced vertices, including the sparse sea layer.
function vertices(layers, layer) {
  const geometry = layers.find(l => l.layer === layer)?.geometry;
  const values = new Map();
  if (geometry) {
    const p = geometry.getAttribute("position");
    for (const i of geometry.getIndex().array) {
      values.set(`${p.getX(i)},${p.getZ(i)}`, p.getY(i));
    }
  }
  return (x, z) => values.get(`${x},${z}`);
}

test("a low lane under a high deck limits the whole cell without lifting nearby terrain", () => {
  const x = 3008, z = 1600;
  const high = triangle(2, x, z, 60);
  const low = triangle(2, x, z, 6, false);
  const paint = triangle(3, x, z, -5);
  const original = low.geometry.getAttribute("position").array.slice();
  const top = vertices(buildBackdrop(x, z, [[high]], false), 5);
  const both = vertices(buildBackdrop(x, z, [[high], [paint, low]], false), 5);
  for (const dx of [0, 8]) for (const dz of [0, 8]) {
    const sx = x + dx, sz = z + dz;
    assert.equal(top(sx, sz), Math.fround(coastHeight(sx, sz)));
    assert.ok(both(sx, sz) > 5.7 && both(sx, sz) < 6);
  }
  assert.deepEqual(low.geometry.getAttribute("position").array, original);
});

test("nearby native earth shapes the apron and fades back to the survey", () => {
  const x = 3008, z = 1600;
  const land = vertices(buildBackdrop(x, z, [[triangle(1, x, z, 44)]], false), 5);
  assert.ok(land(x, z) > 43.7 && land(x, z) < 44);
  assert.ok(land(x - 16, z) < 44 && land(x - 16, z) > coastHeight(x - 16, z) + 5);
  assert.equal(land(x - 64, z), Math.fround(coastHeight(x - 64, z)));
});

test("bridge spans retain bay water while submerged roads and ground stay clear", () => {
  const x = 512, z = 2688;
  const bridge = triangle(2, x, z, 38);
  const crossing = buildBackdrop(x, z, [[bridge]], false);
  assert.equal(vertices(crossing, 6)(x, z), 0);
  assert.equal(vertices(crossing, 5)(x, z), Math.fround(coastHeight(x, z)));
  for (const layer of [1, 2]) {
    const cut = buildBackdrop(x, z, [[bridge, triangle(layer, x, z, -5)]], false);
    assert.ok(vertices(cut, 5)(x, z) < -5);
    const water = vertices(cut, 6);
    assert.equal(water(x, z), undefined);
    assert.equal(water(x - 88, z), 0);
  }
});

test("Strand banks follow the Pacific, bay and Cays inlets on the installed coastal frame", () => {
  // Native X/Z in metres. The coarse survey puts some of these dry banks
  // below sea level and fills part of the bay just south of the Cays.
  for (const [x,z,wet] of [
    [2200,11000,true], [2600,11000,false], [3600,11000,true],
    [3056,10104,false], [2952,11000,false], [3024,12000,true],
  ]) {
    const layers = buildBackdrop(Math.round(x/64)*64, Math.round(z/64)*64, [], false);
    try {
      assert.equal(vertices(layers,5)(x,z) < 0,wet,`bank at ${x},${z}`);
      assert.equal(vertices(layers,6)(x,z) === 0,wet,`water at ${x},${z}`);
      if (x===3024) {
        const sea = layers.find(l=>l.layer===6).geometry;
        const colors = sea.getAttribute("color");
        assert.equal(colors.count, sea.getAttribute("position").count);
        assert.ok(colors.array.some(c=>c>1.1),"missing shallow-water tint");
      }
    } finally {
      for (const {geometry} of layers) geometry.dispose();
    }
  }
});

test("island relief follows mapped water north of the Strand through Glorietta Bay and the Ferry Landing", () => {
  for (const [x,z,wet] of [
    [-640,1632,true], [-672,2072,false], [-976,4024,true], [-640,3968,false],
    [-4160,-144,true], [-4160,1800,false],
  ]) {
    const layers = buildBackdrop(Math.round(x/64)*64, Math.round(z/64)*64, [], false);
    try {
      assert.equal(vertices(layers,5)(x,z) < 0, wet, `ground at ${x},${z}`);
      assert.equal(vertices(layers,6)(x,z) === 0, wet, `water at ${x},${z}`);
    } finally {
      for (const {geometry} of layers) geometry.dispose();
    }
  }
});

test("the CPU patch and distant lattice share world-locked vertices and upward faces", () => {
  const near = buildBackdrop(64, 0, [], false);
  const far = buildBackdrop(0, 0, [], true);
  const a = vertices(near, 5), b = vertices(far, 5);
  for (let z = -160; z <= 160; z += 8) {
    for (let x = -96; x <= 224; x += 8) assert.equal(a(x, z), b(x, z));
  }
  assert.equal(a(232, 0), undefined);
  const mesh = far.find(l => l.layer === 5).geometry;
  const p = mesh.getAttribute("position"), faces = mesh.getIndex().array;
  assert.ok(p.count < 32000);
  let area = 0;
  for (let i = 0; i < faces.length; i += 3) {
    const u = faces[i], v = faces[i + 1], w = faces[i + 2];
    const twice = (p.getZ(v) - p.getZ(u)) * (p.getX(w) - p.getX(u))
      - (p.getX(v) - p.getX(u)) * (p.getZ(w) - p.getZ(u));
    assert.ok(twice > 0 && Number.isFinite(p.getY(u)));
    area += twice / 2;
  }
  assert.equal(area, 4096 * 4096);
});

test("the skyline reaches the far shore and distant footings use the rendered land",async()=>{
  const {reliefSampler}=await import("../src/world/regionalBackdrop.ts");
  const [land]=buildBackdrop(1024,2752,[],true,true);
  const p=land.geometry.getAttribute("position"), y=reliefSampler(land.geometry);
  assert.ok(p.count<32000 && Number.isFinite(y(250,385)));
  for(let i=0; i<p.count; i+=107) assert.ok(Math.abs(y(p.getX(i),p.getZ(i))-p.getY(i))<.0001);
  assert.ok(Number.isNaN(y(1024,6000)));
});

test("exaggerated named river reaches leave protected road and terrain samples intact",async()=>{
  const {carveChannels,riverDistance}=await import("../src/world/regionalRivers.ts");
  const {default:reaches}=await import("../src/world/southBayChannels.json",{with:{type:"json"}});
  const names=new Set(reaches.map(([n])=>n));
  for(const name of ["Sweetwater Riv","Otay Riv","Tijuana Riv","San Diego Riv"]) {
    assert.ok(names.has(name));
    const [x,z]=reaches.find(([n])=>n===name)[1][0];
    assert.equal(riverDistance(x,z),0);
    const h=new Float32Array(9).fill(12),a=new Float32Array(9).fill(Infinity),c=a.slice();
    a[1]=12;
    c[3]=12;
    const marine=new Uint8Array(9);marine[7]=1;
    const water=carveChannels([x-8,x,x+8],[z-8,z,z+8],h,c,a,marine);
    assert.equal(water[4],11.25);
    assert.ok(h[4]<water[4]);
    for(const i of [1,3,7]) { assert.equal(h[i],12); assert.ok(Number.isNaN(water[i])); }
  }
});
