import assert from "node:assert/strict";
import test from "node:test";
import { Euler, Quaternion, Vector3 } from "three";
import { semiControls } from "../src/vehicles/semiControls.ts";
import { workBinding } from "../src/vehicles/workControls.ts";

const white = "stage-semi-truck-white-trailer", dry = "stage-heavy-truck-01";
const truck = {
  vehicle_id: dry, position: [17, 5, 8], rotation: [0, 0, 0, 1], trailer: [0, 0, 0],
  wheels: Array.from({ length: 10 }, () => ({ grounded: true })),
  speed: 0, parking_brake: 1, cockpit_mask: 1 << 26, work_pose: 0,
};
const panel = fields => semiControls({ ...truck, ...fields }, 2.092);

test("only confirmed semi hitches expose controls, including the rig without work equipment", () => {
  assert.equal(panel({ vehicle_id: "sierra" }), undefined);
  assert.equal(panel({ trailer: undefined }), undefined);
  assert.equal(panel({ health: { defeated: true } }), undefined);
  assert.equal(panel({ speed: -.35 }), undefined);
  assert.equal(panel({ vehicle_id: white, work_pose: undefined }).hitch, "detach");
  for (const semi_load of [undefined, "front", "center", "rear"]) {
    const control = panel({ semi_load });
    assert.equal(control.hitch, "detach");
    assert.equal(control.cargo, ({ empty: "front", front: "center", center: "rear", rear: "empty" })[control.load]);
  }
  for (const state of [{ parking_brake: .79 }, { work_pose: 60 }, { wheels: truck.wheels.slice(1) },
    { wheels: [...truck.wheels.slice(1), { grounded: false }] }]) {
    assert.equal(panel(state).cargo, undefined);
    assert.equal(panel(state).hitch, undefined);
  }
  assert.equal(panel({ trailer: [-6.1, 0, 0] }).hitch, undefined);
  assert.equal(panel({ trailer: [6, 0, 0] }).hitch, "detach");
});

test("coupling uses rotated kingpins, with detached doors disabled", () => {
  for (const [vehicle_id, z, origin] of [[dry, 1.7897, 2.092], [white, 2.827, 2.1631]]) {
    const q = new Quaternion().setFromEuler(new Euler(.02, -1.6, .01, "YXZ"));
    function at(gap, height, yaw) {
      const rotated = q.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0,1,0), yaw * Math.PI / 180));
      const pin = new Vector3(0, 1.2 - origin, z);
      const center = new Vector3(...truck.position).add(pin.clone().applyQuaternion(q))
        .sub(pin.applyQuaternion(rotated)).add(new Vector3(gap, height, 0));
      return { ...truck, vehicle_id, rotation: q.toArray(), trailer: undefined,
        wheels: truck.wheels.slice(0,4), parked_semi: [...center.toArray(), ...rotated.toArray()] };
    }
    const aligned = at(.44, .24, 7.9);
    assert.equal(semiControls(aligned, origin).hitch, "attach");
    assert.equal(semiControls(aligned, origin).cargo, undefined);
    assert.equal(workBinding(aligned, "KeyI"), undefined);
    assert.equal(semiControls({ ...aligned, speed: -1 }, origin).hitch, undefined);
    assert.match(semiControls({ ...aligned, speed: -1 }, origin).distance, /^0.44 m/);
    for (const bad of [at(.46, 0, 0), at(0, .26, 0), at(0, 0, -8.1)]) {
      assert.equal(semiControls(bad, origin).hitch, undefined);
    }
  }
  assert.ok(workBinding(truck, "KeyI"));
});
