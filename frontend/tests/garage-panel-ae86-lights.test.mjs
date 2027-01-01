import test from "node:test";
import assert from "node:assert/strict";
import { createRosterSelector } from "../src/vehicles/rosterSelector.ts";
import { createAe86Lighting } from "../src/vehicles/tools/ae86Lighting.ts";
import { canonicalVehicleId } from "../src/vehicles/vehicleIdentity.ts";

const ae = { id: "a", vehicle_id: "ae86" };
const other = { id: "b", vehicle_id: "brz" };
const dt = 1 / 60;
const up = -Math.PI / 3;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, [actual, expected].join(" vs "));
function roster() {
  const select = createRosterSelector(id => canonicalVehicleId(id) === "ae86");
  return (...entities) => select({ snapshot: { entities } });
}

test("low beams stay raised across unrelated joins, reordering, metadata changes and departures", () => {
  const rows = roster();
  const [car] = rows(ae);
  for (let i = 0; i < 180; i++) car.ae86Lights.lift(i * dt, dt, true, false);
  const [brz, joined] = rows(other, { ...ae, team: "red" });
  assert.equal(brz.ae86Lights, undefined);
  assert.equal(joined.ae86Lights, car.ae86Lights);
  close(joined.ae86Lights.lift(180 * dt, dt, true, false), up * (1 - Math.exp(-5 * 181 * dt)));
  const [renamed] = rows({ ...ae, vehicle_id: "TOYOTA_AE86" });
  assert.equal(renamed.ae86Lights, car.ae86Lights);
  assert.equal(rows({ ...ae, vehicle_id: "brz" })[0].ae86Lights, undefined);
  const [fresh] = rows(ae);
  assert.notEqual(fresh.ae86Lights, car.ae86Lights);
  close(fresh.ae86Lights.lift(182 * dt, dt, false, false), 0);
  rows();
  assert.notEqual(rows(ae)[0].ae86Lights, fresh.ae86Lights);
});

test("lids, lens faces and late-mounted beams share one step per frame, even through a dark interval", () => {
  const rows = roster();
  const [driver, remote] = rows(ae, { ...ae, id: "remote" });
  const lens = driver.ae86Lights.lift;
  const alias = { ...driver, vehicle_id: "ae86" };
  for (let i = 0; i < 6; i++) {
    const time = i * dt;
    const expected = up * (1 - Math.exp(-5 * (i + 1) * dt));
    close(lens(time, dt, true, false), expected);
    close(alias.ae86Lights.lift(time, dt, true, false), expected);
    close(driver.ae86Lights.lift(time, dt, true, false), expected);
    close(remote.ae86Lights.lift(time, dt, false, false), 0);
  }
  // Distant traffic only has the lens batch. The full body can arrive mid-close.
  for (let i = 6; i < 10; i++) lens(i * dt, dt, false, false);
  const closed = up * (1 - Math.exp(-5 * 6 * dt)) * Math.exp(-5 * 4 * dt);
  const [detail] = rows(ae);
  close(detail.ae86Lights.lift(9 * dt, dt, false, false), closed);
  const flash = up + (closed - up) * Math.exp(-22 * dt);
  close(detail.ae86Lights.lift(10 * dt, dt, false, true), flash);
  close(lens(10 * dt, dt, true, true), flash);
});

test("standalone pop-up motion is independent and non-road roster selectors stay data-only", () => {
  const first = createAe86Lighting(), second = createAe86Lighting();
  close(first.lift(0, dt, false, true), up * (1 - Math.exp(-22 * dt)));
  close(second.lift(0, dt, false, false), 0);
  close(second.lift(1, -dt, true, true), 0);
  const select = createRosterSelector();
  const rows = select({ snapshot: { entities: [ae] } });
  assert.ok(!("ae86Lights" in rows[0]));
  assert.equal(select({ snapshot: { entities: [{ ...ae, vehicle_mask: 2 }] } }), rows);
});

test("Mesa replaces only the stock fog pair after load and releases it on reset or a detail swap", () => {
  const [car, otherCar] = roster()(ae, { ...ae, id: "other" });
  const lights = car.ae86Lights;
  let first = false, second = false;
  assert.equal(lights.updateFogs(true), 0);
  const release = lights.mountFogs(power => { first = power; });
  for (const low of [true, false]) for (const damage of [0, 1, 2, 3]) {
    const mask = lights.updateFogs(low, damage);
    assert.equal(first, low && !(damage & 1));
    assert.equal(mask, damage | 4);
    assert.equal(otherCar.ae86Lights.updateFogs(low, damage), damage);
  }
  lights.updateFogs(true);
  const restore = lights.mountFogs(power => { second = power; });
  assert.equal(first, false);
  lights.updateFogs(true);
  release();
  assert.equal(second, true);
  restore();
  assert.equal(second, false);
  assert.equal(lights.updateFogs(true, 2), 2);
});

test("the installed Mesa cup lights its textured face without illuminating the bracket or other copies", async t => {
  const { readFile } = await import("node:fs/promises");
  const url = new URL("../public/models/vehicles/land/sports-cars/ae86-mesa/model.glb", import.meta.url);
  const bytes = await readFile(url).catch(e => { if (e.code !== "ENOENT") throw e; });
  if (!bytes || bytes.toString("utf8", 0, 7) === "version") return t.skip("Requires the private Mesa pack");
  const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
  const { assembleAe86Parts } = await import("../src/vehicles/tools/ae86Parts.ts");
  const { scene: mesa } = await loadVehicleGeometry(bytes);
  const car = assembleAe86Parts({ mesa }), otherCar = assembleAe86Parts({ mesa });
  t.after(() => { car.dispose(); otherCar.dispose(); });
  const style = { ae86_parts: { fogs: "mesa" } };
  car.choose(style);
  otherCar.choose(style);
  const cup = car.root.getObjectByName("ae86-fogs-29-6").material;
  const glass = car.root.getObjectByName("ae86-fogs-30-15").material;
  const bracket = car.root.getObjectByName("ae86-fogs-27-5").material;
  const initial = [bracket.emissiveIntensity, glass.opacity];
  assert.ok(cup.map && cup.emissiveMap === cup.map);
  assert.equal(cup.emissiveIntensity, 0);
  const lights = createAe86Lighting();
  const release = lights.mountFogs(car.setFogPower);
  lights.updateFogs(true);
  assert.ok(cup.emissiveIntensity > 0 && glass.emissiveIntensity > 0);
  assert.equal(otherCar.root.getObjectByName("ae86-fogs-29-6").material.emissiveIntensity, 0);
  assert.deepEqual([bracket.emissiveIntensity, glass.opacity], initial);
  car.choose(style, 3 << 4);
  assert.equal(cup.emissiveIntensity, 0);
  car.choose(style);
  lights.updateFogs(true);
  assert.ok(cup.emissiveIntensity > 0);
  release();
  assert.equal(cup.emissiveIntensity, 0);
  assert.equal(glass.emissiveIntensity, 0);
});
