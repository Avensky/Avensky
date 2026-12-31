import { DoubleSide, MathUtils, Mesh, MeshBasicMaterial, Vector3, type Object3D } from "three";

import { isElectraGlide, isPoliceElectra } from "../electraFleet.ts";
export { isElectraGlide } from "../electraFleet.ts";

type Hub = { y: number; z: number };
type Wheel = { wheel_speed?: number | null; steer_angle?: number | null };

// The server uses narrow pairs of contacts. Averaging in chassis space keeps
// the single visible hub centered when left/right heights differ under lean.
function axle(node: Object3D, parts: (Object3D | undefined)[]) {
  const { minTravelM: min = -.06, maxTravelM: max = .06 } = node.userData;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > 0 || max < 0) return;
  // Multi-material glTF nodes can hold several meshes. Cache each primitive's
  // own target indices once, keeping all scene searches out of the frame loop.
  const flex: { weights: number[]; bump: number; droop: number }[] = [];
  for (const part of parts) part?.traverse(child => {
    if (!(child instanceof Mesh) || !child.morphTargetInfluences) return;
    const weights = child.morphTargetInfluences, names = child.morphTargetDictionary;
    const bump = names?.BUMP ?? names?.["0"], droop = names?.DROOP ?? names?.["1"];
    if (bump !== undefined && droop !== undefined && bump !== droop &&
        bump < weights.length && droop < weights.length) flex.push({ weights, bump, droop });
  });
  return { min, max, flex, count: 0, y: 0, steer: 0, speed: 0, spin: 0 };
}

export function bindElectraGlide(root: Object3D, id: string) {
  if (!isElectraGlide(id)) return;
  const steer = root.getObjectByName("STEER"), lower = root.getObjectByName("FORK_LOWER");
  const front = root.getObjectByName("WHEEL_F"), rear = root.getObjectByName("WHEEL_R");
  const arm = root.getObjectByName("SWINGARM");
  if (!steer || !lower || !front || !rear || !arm || lower.parent !== steer ||
      front.parent !== lower || rear.parent !== arm || steer.parent !== arm.parent) return;
  for (const node of [steer, lower, front, arm, rear]) {
    if (!node.position.toArray().every(Number.isFinite) ||
        !node.scale.toArray().every(n => n === 1) || Math.abs(node.quaternion.w) !== 1) return;
  }
  if (front.position.lengthSq() > 1e-10) return;
  const rake = steer.userData.rakeRad;
  if (!Number.isFinite(rake) || rake < 0 || rake >= Math.PI / 2) return;
  const { maxSteerRad = .56 } = steer.userData;
  if (!Number.isFinite(maxSteerRad) || maxSteerRad < 0) return;
  const limit = Math.min(maxSteerRad, .56);
  const axis = new Vector3(0, Math.cos(rake), -Math.sin(rake));
  // Network steer_angle is planar yaw. A raked wheel's forward tangent on
  // level pavement comes from the horizontal projection of its axle normal.
  const yawLimit = Math.atan(Math.tan(limit) * axis.y);
  const rest = lower.position.clone();
  const { y, z } = rear.position;
  const radius = Math.hypot(y, z), initial = Math.atan2(y, -z);
  if (!Number.isFinite(radius) || z >= 0) return;
  const frame = arm.parent;
  if (!frame) return;
  const f = axle(steer, [steer.children.find(child => child.name === "HOSES")]);
  const r = axle(arm, frame.children.filter(child => child.name === "SHOCKS" || child.name === "BELT"));
  if (!f || !r) return;
  const axles = [f, r];
  let twist = 0;
  return {
    forkDegrees: () => MathUtils.radToDeg(twist),
    update(hubs: readonly Hub[], wheels: readonly Wheel[], nominalY: number, delta: number) {
      if (!Number.isFinite(nominalY) || !Number.isFinite(delta)) return;
      for (const a of axles) a.count = a.y = a.speed = a.steer = 0;
      // Hubs is a reusable scratch array. Only the current wheels are live.
      for (let i = 0; i < wheels.length; i++) {
        const hub = hubs[i], speed = wheels[i].wheel_speed ?? 0, angle = wheels[i].steer_angle ?? 0;
        if (!hub || !Number.isFinite(hub.y) || !Number.isFinite(hub.z) || hub.z === 0 ||
            !Number.isFinite(speed) || !Number.isFinite(angle)) continue;
        const a = hub.z > 0 ? f : r;
        a.count++;
        a.y += hub.y;
        a.speed += speed;
        a.steer += angle;
      }
      for (const a of axles) {
        if (!a.count) continue;
        const travel = MathUtils.clamp(a.y / a.count - nominalY, a.min, a.max);
        for (const { weights, bump, droop } of a.flex) {
          weights[bump] = travel > 0 ? travel / a.max : 0;
          weights[droop] = travel < 0 ? travel / a.min : 0;
        }
        a.spin = MathUtils.euclideanModulo(a.spin + a.speed / a.count * MathUtils.clamp(delta, 0, .05), 2 * Math.PI);
        if (a === f) {
          const yaw = MathUtils.clamp(a.steer / a.count, -yawLimit, yawLimit);
          twist = Math.atan(Math.tan(yaw) / axis.y);
          steer.quaternion.setFromAxisAngle(axis, twist);
          lower.position.copy(rest).addScaledVector(axis, travel / axis.y);
          front.rotation.x = a.spin;
        } else {
          // Solve for the requested vertical displacement on the swing arc.
          arm.rotation.x = Math.asin(MathUtils.clamp((y + travel) / radius, -1, 1)) - initial;
          rear.rotation.x = a.spin - arm.rotation.x;
        }
      }
    },
  };
}

// Parent the overlay to each authored lens so front strobes follow STEER.
// Geometry is shared with the cached GLB. Only the overlay material is ours.
export function mountElectraLights(root: Object3D, id: string) {
  if (!isPoliceElectra(id)) return;
  const panes: Mesh<Mesh["geometry"], MeshBasicMaterial>[] = [];
  for (const end of ["FRONT", "REAR"]) {
    for (const color of ["RED", "BLUE"]) {
      const lens = root.getObjectByName(`PATROL_${color}_${end}`);
      if (!(lens instanceof Mesh)) continue;
      const material = new MeshBasicMaterial({
        color: color === "RED" ? 0xff1428 : 0x146bff, transparent: true, depthWrite: false,
        side: DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
      });
      material.forceSinglePass = true;
      const pane = new Mesh(lens.geometry, material);
      pane.name = color;
      pane.visible = false;
      pane.renderOrder = 4;
      lens.add(pane);
      panes.push(pane);
    }
  }
  if (!panes.length) return;
  return {
    update(time: number, on: boolean, reduced: boolean) {
      const mix = reduced ? .5 : .5 + .5 * Math.cos(time * Math.PI * 3);
      for (const pane of panes) {
        pane.visible = on;
        pane.material.opacity = .18 + .79 * (pane.name === "RED" ? mix : 1 - mix);
      }
      return on && !reduced;
    },
    dispose() {
      for (const pane of panes) {
        pane.removeFromParent();
        pane.material.dispose();
      }
    },
  };
}
