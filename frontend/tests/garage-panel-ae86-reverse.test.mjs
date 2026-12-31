import test from "node:test";
import assert from "node:assert/strict";
import { Mesh, Raycaster, ShaderLib, Vector3 } from "three";
import { isReverseGear, TelemetryFields } from "../src/store/session/vehicleConfigStore.ts";
import { ae86LensMaterial } from "../src/vehicles/tools/ae86Lamps.ts";
import { prepareRoadLampSurface } from "../src/vehicles/tools/roadLampSurface.ts";
import { lensProfiles } from "../src/vehicles/tools/roadLensData.ts";

test("reverse-only, combined and reassigned AE86 slots never share a gear", t => {
  const draw = prepareRoadLampSurface(lensProfiles.ae86, 2);
  const brz = prepareRoadLampSurface(lensProfiles.brz, 1);
  t.after(() => { draw.dispose(); brz.dispose(); });
  assert.equal(brz.reverse, undefined);
  assert.equal(draw.geometry.attributes.reversing, draw.reverse);
  assert.ok(draw.reverse.isInstancedBufferAttribute);
  const rev = isReverseGear("driver", { gear: -1, telemetry_mask: TelemetryFields.GEAR });
  const unknown = isReverseGear("peer", { gear: -1, telemetry_mask: 0 });
  const idle = isReverseGear("driver", { gear: 0, telemetry_mask: TelemetryFields.GEAR });
  assert.ok(draw.write(0, 0, 0, 0, 0, 0, 0, rev));
  assert.equal(draw.write(1, 0, 0, 0, 0, 0, 0, unknown), false);
  draw.upload();
  assert.ok(draw.reverse.version > 0);
  assert.deepEqual([...draw.reverse.array], [1,0]);
  assert.equal(draw.write(0, 0, 0, 0, 0, 0, 0, rev), false);
  // A different driver moves into the first visible slot while both cars signal.
  const combined = [2,1,2,1,-Math.PI / 3,5];
  assert.ok(draw.write(0, ...combined, idle));
  assert.ok(draw.write(1, ...combined, rev));
  assert.deepEqual([...draw.reverse.array], [0,1]);
  assert.equal(draw.write(1, ...combined, rev), false);
  assert.ok(draw.write(1, ...combined, idle));
  assert.deepEqual([...draw.reverse.array], [0,0]);
  assert.deepEqual([...draw.covers.array], [5,5]);
  assert.deepEqual([...draw.state.array], [2,1,2,1,2,1,2,1]);
});

test("AE86 lower stacked bulbs have powered faces and inboard reflectors have none", t => {
  const draw = prepareRoadLampSurface(lensProfiles.ae86, 1);
  const cover = ae86LensMaterial();
  t.after(() => { draw.dispose(); cover.dispose(); });
  const lamps = new Mesh(draw.geometry, draw.material);
  const probe = (x,y) => new Raycaster(new Vector3(x,y,-3), new Vector3(0,0,1), 0, 1.2)
    .intersectObject(lamps).length;
  for (const sign of [-1, 1]) {
    for (const x of [.441,.472,.503]) for (const y of [.629,.655,.681]) {
      assert.ok(probe(sign*x-.029,y));
    }
    assert.ok(probe(sign*.472-.029,.718));
    assert.equal(probe(sign*.32-.029,.685), 0);
  }
  const shader = { ...ShaderLib.standard };
  cover.onBeforeCompile(shader);
  const detail = ae86LensMaterial(cover);
  t.after(() => detail.dispose());
  const original = { ...ShaderLib.standard };
  detail.onBeforeCompile(original);
  assert.match(shader.vertexShader, /#define AE86_FLEET_GLASS/);
  assert.doesNotMatch(original.vertexShader, /#define AE86_FLEET_GLASS/);
  assert.notEqual(cover.customProgramCacheKey(), detail.customProgramCacheKey());
  assert.match(shader.fragmentShader, /ae86Marker \* smoothstep/);
  assert.match(shader.fragmentShader, /clearPane = ae86Reverse\(pane\)/);
  assert.match(draw.material.fragmentShader, /reverseCell = ae86Reverse\(pane\)/);
});
