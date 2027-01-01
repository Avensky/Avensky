import assert from "node:assert/strict";
import test from "node:test";
import { Mesh, Raycaster, Vector3 } from "three";
import { prepareRoadLampSurface } from "../src/vehicles/tools/roadLampSurface.ts";
import { bytes, lensGeometry, lensProfiles } from "../src/vehicles/tools/roadLensData.ts";
import { fitCharger70Rear } from "../src/vehicles/tools/charger70Rear.ts";

test("Charger keeps the original circuits and fits one plate lens and two valance lamps", () => {
  const profile = lensProfiles.charger70;
  const old = new Int16Array(bytes(profile.xyz).buffer), roles = bytes(profile.role);
  const indices = new Uint16Array(bytes(profile.indices).buffer);
  const geometry = lensGeometry(profile);
  const mm = Int16Array.from(geometry.attributes.position.array, n => Math.round(1000 * n));
  const role = geometry.attributes.lensRole.array, index = geometry.index.array;
  const plate = roles.indexOf(10);
  assert.deepEqual(mm.subarray(0, plate * 3), old.subarray(0, plate * 3));
  assert.deepEqual(role.subarray(0, plate).map(r => r === 12 ? 1 : r), roles.subarray(0, plate));
  assert.deepEqual(index.filter(i => i < plate), indices.filter(i => roles[i] !== 10));

  const faces = new Set(), reverseArea = new Map([[-1, 0], [1, 0]]);
  let plateArea = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = index.subarray(i, i + 3);
    if (role[a] !== 10 && role[a] !== 11) continue;
    assert.equal(role[b], role[a]);
    assert.equal(role[c], role[a]);
    const key = [a, b, c].sort((x, y) => x - y).join("/");
    assert.ok(!faces.has(key), "a second pass would overlight the bulb");
    faces.add(key);
    const dx = v => mm[3 * v] - mm[3 * a];
    const dy = v => mm[3 * v + 1] - mm[3 * a + 1];
    const dz = v => mm[3 * v + 2] - mm[3 * a + 2];
    if (role[a] === 10) {
      const area = (dx(b) * dz(c) - dz(b) * dx(c)) / 2;
      assert.ok(area > 0, "plate lamp faces down");
      plateArea += area;
      for (const v of [a, b, c]) {
        assert.ok(Math.abs(mm[3 * v]) <= 25 && mm[3 * v + 1] < 0 && mm[3 * v + 1] >= -10);
        assert.ok(mm[3 * v + 2] >= -2611 && mm[3 * v + 2] <= -2596);
      }
    } else {
      const area = (dy(b) * dx(c) - dx(b) * dy(c)) / 2;
      assert.ok(area > 0, "backup lens faces aft");
      const side = Math.sign(mm[3 * a]);
      reverseArea.set(side, reverseArea.get(side) + area);
      for (const v of [a, b, c]) {
        const x = side * mm[3 * v] - 375, y = mm[3 * v + 1] + 170;
        const clearance = -2530 + .04 * x - .51 * y - mm[3 * v + 2];
        assert.ok(clearance > 2 && clearance < 6, "follows the sloped valance");
        if (v !== a) assert.ok(Math.abs(Math.hypot(x, y / .893) - 42) < 1);
      }
    }
  }
  assert.ok(plateArea > 500 && plateArea < 700);
  for (const area of reverseArea.values()) assert.ok(area > 4800 && area < 5000);
  assert.deepEqual(fitCharger70Rear(mm, role, index), { mm, role, index });
  geometry.dispose();
});

test("Charger road beams originate at the two low beams and each inner cup is high-only", t => {
  const profile = lensProfiles.charger70;
  const draw = prepareRoadLampSurface(profile, 2);
  t.after(() => draw.dispose());
  const { geometry, material } = draw;
  assert.equal(material.defines.CHARGER_OPTICS, 1);
  assert.equal(material.defines.FITTED_LENSES, undefined);
  const mesh = new Mesh(geometry, material);
  assert.equal(profile.mounts.length, 2);
  const sides = new Set();
  for (const [x, y, z] of profile.mounts) {
    sides.add(Math.sign(x));
    for (const [cx, code] of [[x, 1], [Math.sign(x)*.511, 12]]) {
      const hits = new Raycaster(new Vector3(cx, y, z+.05), new Vector3(0,0,-1), 0, .07).intersectObject(mesh);
      assert.ok(hits.length);
      for (const { face } of hits) {
        for (const i of [face.a, face.b, face.c]) assert.equal(geometry.attributes.lensRole.getX(i), code);
      }
    }
  }
  assert.deepEqual(sides, new Set([-1, 1]));
});

test("Charger reverse-only and simultaneous stop/turn states stay with the right car as slots shift", t => {
  const draw = prepareRoadLampSurface(lensProfiles.charger70, 2);
  const other = prepareRoadLampSurface(lensProfiles.camaro, 1);
  t.after(() => { draw.dispose(); other.dispose(); });
  assert.equal(other.housings, false);
  assert.equal(other.reverse, undefined);
  assert.equal(other.material.defines.CHARGER_OPTICS, undefined);
  assert.equal(draw.housings, true);
  assert.equal(draw.geometry.attributes.reversing, draw.reverse);
  assert.ok(draw.write(0, 0, 0, 0, 0, 0, 0, true));
  assert.ok(draw.write(1, 1, 1, 2, 0, 0, 0, false));
  draw.upload();
  assert.ok(draw.reverse.version > 0);
  assert.deepEqual([...draw.reverse.array], [1, 0]);
  assert.deepEqual([...draw.state.array], [0,0,0,0, 1,1,2,0]);
  assert.ok(draw.write(0, 1, 1, 1, 0, 0, 0, false));
  assert.ok(draw.write(1, 1, 1, 2, 0, 0, 0, true));
  assert.deepEqual([...draw.reverse.array], [0, 1]);
  assert.deepEqual([...draw.state.array], [1,1,1,0, 1,1,2,0]);
  assert.equal(draw.write(1, 1, 1, 2, 0, 0, 0, true), false);
  assert.ok(draw.write(1, 1, 1, 2, 0, 0, 0, false));
  assert.deepEqual([...draw.reverse.array], [0, 0]);
});
