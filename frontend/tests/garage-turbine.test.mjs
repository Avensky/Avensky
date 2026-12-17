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

test("every garage theme colors the same glass and pads, including automatic and high contrast", async () => {
  const { GARAGE_LIGHT_COLORS } = await import("../src/theme/garageLighting.ts");
  const { selectedGarageTheme } = await import("../src/theme/catalog.ts");
  const pad = createGarageTurbine(3.1);
  const { rimLow, rimBase, rimHigh } = pad.uniforms;
  const colors = [rimLow.value, rimBase.value, rimHigh.value];
  const material = pad.mesh.material, version = material.version;
  for (const [name, accent] of Object.entries(GARAGE_LIGHT_COLORS)) {
    pad.setTheme(selectedGarageTheme({ theme: "navy", garageEffects: { theme: name } }));
    assert.equal("#" + rimBase.value.getHexString(), accent);
    assert.equal(new Set(colors.map(c => c.getHex())).size, 3);
  }
  pad.setTheme(selectedGarageTheme({ theme: "strawberry", garageEffects: { theme: "auto" } }));
  assert.equal("#" + rimBase.value.getHexString(), GARAGE_LIGHT_COLORS.strawberry);
  pad.setTheme("black-red", true);
  assert.ok(colors.every(c => c.getHex() === 0xffffff));
  assert.equal(pad.mesh.material, material);
  assert.equal(pad.mesh.material.version, version);
  pad.dispose();
});

test("a parked spool drifts gently, motion brings the surge and leaving dissipates it", () => {
  const pad = createGarageTurbine(3.1);
  const { flow, launch, bladeAngle } = pad.uniforms;
  const step = (speed, engaged = true, still = false) => pad.advance(1/60, engaged, still, speed);
  assert.equal(step(0, false), false);
  for (let i = 0; i < 240; i++) step(.01);
  assert.ok(flow.value > 0);
  assert.equal(launch.value, 0);
  const angle = bladeAngle.value;
  step(0);
  const idleStep = bladeAngle.value - angle;
  for (let i = 0; i < 24; i++) step(1.6);
  assert.equal(launch.value, 1);
  const moving = bladeAngle.value;
  step(1.6);
  assert.ok(bladeAngle.value - moving > idleStep * 2);
  for (let i = 0; i < 60; i++) step(0);
  assert.equal(launch.value, 0);
  for (let i = 0; i < 24; i++) step(-1.4);
  assert.equal(launch.value, 1);
  const frozen = [bladeAngle.value, flow.value];
  assert.equal(step(1.5, true, true), false);
  assert.deepEqual([bladeAngle.value, flow.value], frozen);
  assert.equal(launch.value, 0);
  for (let i = 0; i < 24; i++) step(1.4);
  for (let i = 0; i < 100; i++) step(3, false);
  assert.equal(launch.value, 0);
  assert.equal(step(4, false), false);
  pad.dispose();
});
