import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3, Group, Mesh } from "three";
import { createGarageTurbine, pressureCell } from "../src/game/preview/garageTurbine.ts";

test("the footprint selects the nearest honeycomb at either side of the origin", () => {
  const cell = new Vector3();
  pressureCell(.239, 0, cell);
  assert.equal(cell.x, 0);
  pressureCell(.241, 0, cell);
  assert.equal(cell.x, .48);
  pressureCell(-.3, -.42, cell);
  assert.equal(cell.x, -.24);
  assert.ok(Math.abs(cell.y + .24*Math.sqrt(3)) < 1e-6);
  const pad = createGarageTurbine(3.1);
  const active = () => pad.uniforms.pressure.value.filter(c => c.z > 0);
  pad.press(2.91, .2);
  assert.equal(active().length, 0, "glass turbine rim has no pressure pads");
  for (let i=0; i<60; i++) {
    pad.press(.1, .03);
    pad.press(.12, -.04);
    assert.equal(pad.advance(1/60, false, false), false, "a still foot can sleep");
  }
  assert.equal(active().length, 1);
  pad.press(.54, .01);
  assert.equal(pad.advance(.1, false, false), true);
  assert.equal(active().length, 2);
  for (let i=0; i<7; i++) { pad.press(.54,.01); pad.advance(.1, false, false); }
  assert.equal(active().length, 1);
  assert.equal(active()[0].x, .48);
  for (let i=0; i<7; i++) pad.advance(.1, false, false);
  assert.equal(active().length, 0);
  pad.dispose();
});

test("boarding powers the optical ring without rotating the car or the walkable floor", () => {
  const pad = createGarageTurbine(3.1), floor = new Group();
  floor.position.set(-3.1,0,.8);
  floor.add(pad.mesh);
  floor.updateMatrixWorld();
  const rest = pad.mesh.matrixWorld.clone();
  assert.ok(pad.mesh instanceof Mesh && pad.mesh.geometry.parameters.radius === 3.1);
  for(let i=0; i<240; i++) assert.ok(pad.advance(1/60, true, false));
  assert.equal(pad.uniforms.charge.value, 1);
  assert.ok(pad.uniforms.bladeAngle.value > 0);
  floor.updateMatrixWorld();
  assert.ok(rest.equals(pad.mesh.matrixWorld));
  for (let i=0; i<120; i++) pad.advance(1/60,false,false);
  assert.equal(pad.uniforms.charge.value, 0);
  assert.equal(pad.advance(.05,false,false), false);
  const angle = pad.uniforms.bladeAngle.value;
  assert.equal(pad.advance(.1,true,true), false);
  assert.equal(pad.uniforms.bladeAngle.value, angle);
  assert.equal(pad.advance(.1,false,true), false);
  assert.equal(pad.uniforms.charge.value, 0);
  pad.dispose();
});
