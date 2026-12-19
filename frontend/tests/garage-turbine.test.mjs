import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3, Group, Mesh } from "three";
import { createGarageTurbine, pressureCell } from "../src/game/preview/garageTurbine.ts";
import { finCount, finsPerWave } from "../src/game/preview/turbineSurface.ts";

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

test("a sleeping deck breathes and cycles its spectrum on idle ticks without moving the car", () => {
  const pad = createGarageTurbine(3.1);
  pad.setTheme("deep-purple");
  const { breath, flash, bladeAngle } = pad.uniforms;
  const [first, second] = pad.lights.children;
  assert.equal(pad.lights.children.length, 2);
  for (const lamp of [first, second]) {
    assert.ok(lamp.isPointLight && !lamp.castShadow && lamp.distance <= 12);
  }
  const start = first.color.getHex(), hues = new Set();
  let peak = 0;
  for (let i = 0; i < 220; ++i) {
    assert.equal(pad.advance(.1, false, false), false);
    assert.equal(flash.value, 0);
    assert.equal(bladeAngle.value, 0);
    peak = Math.max(peak, breath.value);
    assert.ok(first.intensity >= 1.6 && first.intensity <= 2.5);
    assert.equal(first.intensity, second.intensity);
    hues.add(first.color.getHex());
  }
  assert.ok(peak > .99 && hues.size > 190);
  assert.equal(first.color.getHex(), start);
  pad.dispose();
});

test("the rim flashes during wind-up while the room brightens smoothly and peaks on wheel travel", () => {
  const pad = createGarageTurbine(3.1);
  const [lamp] = pad.lights.children;
  const tick = speed => pad.advance(1/60, true, false, speed);
  const glints = speed => {
    let count = 0;
    for (let i = 0; i < 300; i++) {
      const before = lamp.intensity, last = pad.uniforms.flash.value;
      tick(speed);
      if (last < .8 && pad.uniforms.flash.value >= .8) count++;
      assert.ok(Math.abs(before - lamp.intensity) < .012, "rim glints must not flash the room");
    }
    return count;
  };
  for (let i = 0; i < 240; ++i) tick(0);
  const held = glints(0);
  assert.ok(lamp.intensity > 10 && lamp.intensity < 12);
  for (let i = 0; i < 30; ++i) tick(2);
  const moving = glints(2);
  assert.ok(held >= 5 && moving > held && moving <= 10);
  assert.ok(lamp.intensity > 25 && lamp.intensity <= 27);
  for (let i = 0; i < 120; ++i) pad.advance(1/60, false, false, 4);
  assert.ok(lamp.intensity < 2.5);
  assert.equal(pad.uniforms.flash.value, 0);
  pad.dispose();
});

test("accessibility and brightness changes keep the same light objects and suppress pulsing", () => {
  const pad = createGarageTurbine(3.1);
  const [lamp] = pad.lights.children;
  const snapshot = () => [lamp.color.getHex(), lamp.intensity, pad.uniforms.bladeAngle.value, pad.uniforms.finTravel.value, pad.uniforms.flow.value];
  for (const contrast of [false, true]) {
    pad.setTheme("forest", contrast);
    const tick = () => pad.advance(.1, true, !contrast, 2);
    tick();
    const frozen = snapshot();
    for (let i = 0; i < 60; i++) {
      assert.equal(tick(), false);
      assert.deepEqual(snapshot(), frozen);
      assert.equal(pad.uniforms.flash.value, 0);
      assert.equal(pad.uniforms.breath.value, 0);
    }
    if (contrast) assert.equal(lamp.intensity, 0);
  }
  pad.setTheme("navy");
  pad.setBrightness(0);
  pad.advance(.1, true, false, -2);
  assert.equal(lamp.intensity, 0);
  assert.equal(pad.lights.children[0], lamp);
  pad.dispose();
});

test("four light waves overtake the rotor while the same pressure cells stay lit", () => {
  const pad = createGarageTurbine(3.1);
  const { finTravel, bladeAngle, pressure } = pad.uniforms;
  assert.equal(finCount / finsPerWave, 4);
  const step = (engaged, speed = 0, dt = .1) => {
    pad.press(.48, 0);
    const before = bladeAngle.value, color = finTravel.value;
    pad.advance(dt, engaged, false, speed);
    const turn = ((bladeAngle.value - before) / (2 * Math.PI) + 1) % 1 * finCount;
    const travel = (finTravel.value - color + finsPerWave) % finsPerWave;
    assert.ok(turn < .5 && travel > 0 && travel <= 1.000001);
    assert.ok(pressure.value.some(p => p.x === .48 && p.z === 1));
    return { turn, travel };
  };
  for (let i = 0; i < 45; ++i) {
    const idle = step(false);
    assert.equal(idle.turn, 0);
    assert.ok(Math.abs(idle.travel - .2) < 1e-6);
  }
  for (let i = 0; i < 34; ++i) step(true);
  const held = step(true, 0, 1/30);
  for (let i = 0; i < 480; ++i) step(true, 1.5, 1/30);
  const fast = step(true, 1.5, 1/30);
  assert.ok(fast.turn > 2 * held.turn && fast.travel > held.travel);
  step(true, 2, .2);
  pad.dispose();
});

test("live palette changes recolor fins and spill without interrupting the chase or tire contacts", async () => {
  const { GARAGE_LIGHT_COLORS } = await import("../src/theme/garageLighting.ts");
  const pad = createGarageTurbine(3.1);
  const { markerColor, rimBase, rimLow, rimHigh, spectrumLow, spectrumHigh, pressure, finTravel, bladeAngle } = pad.uniforms;
  const [warm, cool] = pad.lights.children;
  const phase = () => [finTravel.value, bladeAngle.value, warm.intensity, pressure.value[0].z];
  for (const rolling of [false, true]) {
    for (let i = 0; i < 110; i++) {
      pad.press(0, 0);
      pad.advance(.1, rolling, false, rolling ? 2 : 0);
    }
    const before = phase(), pairs = new Set();
    for (const [theme, accent] of Object.entries(GARAGE_LIGHT_COLORS)) {
      pad.setTheme(theme);
      assert.deepEqual(phase(), before);
      assert.equal("#" + markerColor.value.getHexString(), accent);
      assert.ok(warm.color.equals(spectrumHigh.value) && cool.color.equals(spectrumLow.value));
      pairs.add(warm.color.getHexString() + cool.color.getHexString());
      for (const [lit, target] of [[warm.color, rimHigh.value], [cool.color, rimLow.value]]) {
        for (const c of ["r", "g", "b"]) assert.ok(Math.abs(lit[c] - target[c]) <= (rolling ? .121 : .321));
      }
    }
    assert.equal(pairs.size, Object.keys(GARAGE_LIGHT_COLORS).length);
    pad.setTheme("forest", false, "navy");
    const pinned = [rimBase.value, warm.color, cool.color].map(c => c.getHex());
    pad.setTheme("forest", false, "scarlet");
    assert.deepEqual([rimBase.value, warm.color, cool.color].map(c => c.getHex()), pinned);
    assert.equal("#" + markerColor.value.getHexString(), GARAGE_LIGHT_COLORS.scarlet);
  }
  pad.setTheme("forest", true, "scarlet");
  assert.equal(markerColor.value.getHex(), 0xffffff);
  assert.equal(warm.intensity, 0);
  pad.dispose();
});
