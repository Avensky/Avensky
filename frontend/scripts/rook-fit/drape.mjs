import { MathUtils, Vector3, Matrix4, Quaternion } from "three";
const { smoothstep: smooth } = MathUtils;

// Pose-space preview only. Work in the actor frame so a garage/world transform
// cannot affect the fitted surface. Input bind positions are native metres.
export function poseField(root) {
  const fromWorld = new Matrix4().copy(root.matrixWorld).invert();
  const joint = (name) => root.getObjectByName(name).getWorldPosition(new Vector3()).applyMatrix4(fromWorld);
  const sides = ["r", "l"].map((side) => {
    const hip = joint("thigh_" + side),
      axis = joint("calf_" + side)
        .sub(hip)
        .normalize();
    const shoulder = joint("upperarm_" + side),
      arm = joint("lowerarm_" + side)
        .sub(shoulder)
        .normalize();
    const angle = Math.atan2(axis.z, -axis.y);
    const lift = smooth(angle, 0.23, 0.96);
    const sign = side === "l" ? 1 : -1;
    const pivot = new Vector3(sign * 0.17835, 1.39525, 0.01402);
    const rest = new Vector3(sign * 0.13122, -0.22026, -0.01033).normalize();
    const swing = new Quaternion().setFromUnitVectors(rest, arm);
    const raised = smooth(arm.z, 0.1, 0.72);
    return { hip, axis, shoulder, arm, lift, pivot, swing, raised };
  });
  // A hand near the hem can press it against the leg. Approximate the
  // palm and fingers in pose space without altering their animation.
  const pads = [];
  for (const side of ["l", "r"]) {
    if (!root.getObjectByName("hand_" + side)) continue;
    const wrist = joint("hand_" + side);
    const palm = joint("middle_01_" + side).lerp(wrist, 0.5);
    pads.push([wrist, 0.043], [palm, 0.052]);
    for (const finger of ["index", "middle", "ring", "pinky", "thumb"]) {
      for (const part of ["01", "02", "03"]) {
        pads.push([joint(finger + "_" + part + "_" + side), part === "01" ? 0.032 : 0.029]);
      }
    }
  }
  const offset = new Vector3(),
    center = new Vector3();
  return (p, bind, layer, armWeight = 0) => {
    p.applyMatrix4(fromWorld);
    const { x, y, z } = bind,
      lateral = Math.abs(x);
    const { shoulder, arm, pivot, swing, raised } = sides[Number(x > 0)];
    if (y > 1.16 && lateral > 0.095) {
      const sleeve = smooth(lateral, 0.095, 0.218) * smooth(y, 1.16, 1.335);
      const cap = offset.subVectors(bind, pivot).applyQuaternion(swing);
      if (layer === "shirt") cap.multiplyScalar(0.88);
      p.lerp(cap.add(shoulder), sleeve * raised * 0.38);
      if (layer === "shirt") {
        const along = Math.max(0, offset.subVectors(p, shoulder).dot(arm));
        center.copy(shoulder).addScaledVector(arm, along);
        const radius = center.distanceTo(p);
        const tuck = (1 - smooth(along, 0.1, 0.23)) * sleeve * 0.72;
        if (radius > 0.064) p.lerp(center, tuck * (1 - 0.064 / radius));
        // Keep the torso side of the armhole inside the outer panel.
        const side = smooth(lateral, 0.105, 0.17) * (1 - smooth(lateral, 0.2, 0.265));
        const seam = side * smooth(y, 1.17, 1.26) * (1 - smooth(y, 1.34, 1.4));
        p.x -= Math.sign(x) * 0.034 * seam * (1 - smooth(armWeight, 0.4, 0.86));
      }
    }
    if (layer !== "gorget" && armWeight < 0.25 && y < 1.225 && z > 0.015 && lateral < 0.27) {
      const left = smooth(x, -0.068, 0.068);
      const cover =
        smooth(z, 0.015, 0.098) *
        (1 - smooth(y, 1.035, 1.225)) *
        (1 - smooth(armWeight, 0.02, 0.25)) *
        (1 - smooth(lateral, 0.22, 0.27));
      const height = layer === "vest" ? 0.163 : 0.137;
      let dy = 0,
        dz = 0,
        dx = 0;
      for (let i = 0; i < 2; i++) {
        const { hip, axis, lift } = sides[i];
        if (!lift) continue;
        const weight = (i ? left : 1 - left) * lift * cover;
        const depth = Math.max(0, 1.12 - y);
        const reach = 0.095 + depth * 0.55 + 0.43 * (z - 0.17);
        // Take the flexion component separately from lateral leg spread.
        const angle = Math.min(1.86, Math.atan2(axis.z, -axis.y));
        const up = -Math.cos(angle),
          forward = Math.sin(angle);
        const waist = smooth(y, 0.93, 1.125);
        const radius = height + 0.26 * (z - 0.18) - 0.065 * depth + 0.042 * waist;
        const lead = reach + waist * 0.086 * smooth(angle, 0.8, 1.8);
        dy += weight * (hip.y + forward * radius + up * lead - p.y);
        dz += weight * (hip.z - up * radius + forward * lead - p.z);
        dx += weight * (x + axis.x * depth * 0.53 - p.x);
      }
      p.x += dx;
      p.y += dy;
      p.z += dz;
    }
    if (layer !== "gorget" && armWeight < 0.25 && y < 1.2 && lateral < 0.28) {
      const side = smooth(lateral, 0.075, 0.22);
      const nx = Math.sign(x) * side,
        nz = (1 - side) * Math.sign(z - 0.02);
      const length = Math.hypot(nx, nz) || 1;
      let pinch = 0;
      for (const [c, radius] of pads) {
        const dist2 = p.distanceToSquared(c);
        if (dist2 > 0.01) continue;
        const outward = ((p.x - c.x) * nx + (p.z - c.z) * nz) / length;
        const across2 = Math.max(0, dist2 - outward * outward);
        const depth = (outward + radius) * (1 - smooth(across2, 0.00035, 0.004)) * (1 - smooth(dist2, 0.0036, 0.01));
        pinch = Math.max(pinch, depth);
      }
      pinch = Math.min(pinch, 0.056) * (1 - smooth(y, 1.12, 1.2)) * (1 - smooth(armWeight, 0.02, 0.25));
      p.x -= (pinch * nx) / length;
      p.z -= (pinch * nz) / length;
    }
    return p.applyMatrix4(root.matrixWorld);
  };
}
