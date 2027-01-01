import assert from "node:assert/strict";
import test from "node:test";
import { lensGeometry, lensProfiles } from "../src/vehicles/tools/roadLensData.ts";
import { prepareRoadLampSurface } from "../src/vehicles/tools/roadLampSurface.ts";

test("Timecar has two outboard passing lamps, two high beams and six separate clear reverse panes", t => {
  const profile = lensProfiles.timecar, snapshot = structuredClone(profile);
  const geometry = lensGeometry(profile);
  t.after(() => geometry.dispose());
  const { position: p, lensRole: roles } = geometry.attributes;
  const sides = new Map([[1, new Set()], [-1, new Set()]]);
  const panes = new Map();
  const index = geometry.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const ids = index.slice(i, i+3), side = Math.sign(p.getX(ids[0])), role = roles.getX(ids[0]);
    for (const v of ids) {
      assert.equal(roles.getX(v), role);
      const x = Math.abs(p.getX(v));
      if (role === 1 || role === 12) {
        assert.equal(Math.sign(p.getX(v)), side);
        assert.ok(p.getZ(v) > 2.03);
        assert.ok(role === 1 ? x > .54 && x < .71 : x > .36 && x < .521);
        sides.get(side).add(role);
      }
      if (role === 11) {
        assert.ok(x > .29 && x < .338 && p.getZ(v) < -1.99);
        assert.equal(Math.sign(p.getX(v)), side);
        const row = Math.round((p.getY(v)-.054)/.048);
        assert.ok(row >= 0 && row <= 2);
        const key = side + "/" + row;
        if (!panes.has(key)) panes.set(key, new Set());
        panes.get(key).add(v);
      }
    }
  }
  for (const roles of sides.values()) assert.deepEqual(roles, new Set([1,12]));
  assert.equal(panes.size, 6);
  for (const vertices of panes.values()) assert.equal(vertices.size, 4);
  for (const [x,y,z] of profile.mounts) {
    assert.ok(Math.abs(Math.abs(x)-.622) < .002 && Math.abs(y+.068) < .002 && Math.abs(z-2.04) < .01);
  }
  assert.deepEqual(profile, snapshot);
});

test("Timecar reverse is independent of brake, signal and beam state for each visible car", t => {
  const lamp = prepareRoadLampSurface(lensProfiles.timecar, 2);
  t.after(() => lamp.dispose());
  assert.equal(lamp.material.defines.TIMECAR_OPTICS, 1);
  assert.ok(lamp.material.depthTest && !lamp.material.depthWrite);
  assert.equal(lamp.material.polygonOffsetFactor, 0, "edge-on cell walls must stay behind the exhaust");
  assert.equal(lamp.geometry.attributes.reversing, lamp.reverse);
  assert.equal(lamp.write(0, 0,0,0,0, 0,0, true), true);
  assert.equal(lamp.write(0, 0,0,0,0, 0,0, true), false);
  assert.equal(lamp.write(1, 2,1,2,1, 0,0, false), true);
  lamp.upload();
  assert.ok(lamp.reverse.version > 0);
  assert.deepEqual([...lamp.reverse.array], [1,0]);
  assert.equal(lamp.write(1, 2,1,2,1, 0,0, true), true);
  assert.equal(lamp.write(0, 0,0,0,0, 0,0, false), true);
  assert.deepEqual([...lamp.reverse.array], [0,1]);
  assert.deepEqual([...lamp.state.array], [0,0,0,0, 2,1,2,1]);
});
