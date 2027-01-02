import { MathUtils, Vector3, type Object3D } from "three";

// Both pins are authored pivots. The barrel lives on the table, while
// the moving rod is a child of the pitching ladder.
function liftRam(base: Object3D, barrel: Object3D, rod: Object3D) {
  const delta = new Vector3();
  function angle() {
    delta.copy(rod.position).applyQuaternion(base.quaternion).add(base.position).sub(barrel.position);
    return Math.atan2(-delta.y, delta.z);
  }
  const rest = angle();
  return () => {
    barrel.rotation.x = angle() - rest;
    rod.rotation.x = barrel.rotation.x - base.rotation.x;
  };
}

export function fireLadder(root: Object3D) {
  const part = (name: string) => root.getObjectByName(name);
  const pads = part("stabilizer_pads"), shafts = part("stabilizer_shafts");
  const table = part("ladder_turntable"), base = part("ladder_base");
  const one = part("ladder_fly_1"), two = part("ladder_fly_2"), three = part("ladder_fly_3");
  const left = part("lift_ram_L_barrel"), right = part("lift_ram_R_barrel");
  const rodL = part("lift_ram_L_rod"), rodR = part("lift_ram_R_rod");
  if (!pads || !shafts || !table || !base || !one || !two || !three || !left || !right || !rodL || !rodR ||
      !table.parent || pads.parent !== table.parent || shafts.parent !== table.parent ||
      base.parent !== table || one.parent !== base || two.parent !== one || three.parent !== two ||
      left.parent !== table || right.parent !== table || rodL.parent !== base || rodR.parent !== base) return;
  const height = pads.position.y, length = shafts.userData.shaftLength;
  if (!Number.isFinite(length) || length <= 0 || height <= 0) return;
  const liftLeft = liftRam(base, left, rodL), liftRight = liftRam(base, right, rodR);
  const stages = [one, two, three].map(fly => ({ fly, z: fly.position.z }));

  const set = (t: number) => {
    if (!Number.isFinite(t)) return;
    // Seat all four feet before lifting. Limit pitch to keep at least
    // 7 cm of rod inside each barrel. Slew only after clearing the cab.
    const down = height * MathUtils.smoothstep(t, 0, .14);
    pads.position.y = height - down;
    shafts.scale.y = 1 + down / length;
    base.rotation.x = -Math.PI / 6 * MathUtils.smoothstep(t, .14, .5);
    liftLeft();
    liftRight();
    table.rotation.y = Math.PI / 9 * MathUtils.smoothstep(t, .5, .7);
    const reach = 1.3 * MathUtils.smoothstep(t, .7, 1);
    for (const { fly, z } of stages) fly.position.z = z + reach;
  };
  return {
    label: "Aerial ladder", seconds: 8,
    stops: [{ name: "Stowed", at: 0 }, { name: "Raised", at: .5 }, { name: "Extended", at: 1 }],
    set, reset: () => set(0),
  };
}
