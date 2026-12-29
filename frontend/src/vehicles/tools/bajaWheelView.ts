import { MathUtils, type Object3D } from "three";
import type { createWheelPoseSolver } from "./bajaWheelPose.ts";

type Solver = Pick<ReturnType<typeof createWheelPoseSolver>, "hubs" | "sample" | "reset">;
type Frame = Parameters<Solver["sample"]>[0];
type Corner = { left: boolean; steers: boolean };
type Assembly = {
  definition: Corner;
  pivot: Object3D;
  spin: Object3D;
  brake: Object3D;
  // Supply the independently verified lists, never infer them from shape.
  rollingParts: readonly Object3D[];
  brakeParts: readonly Object3D[];
};

function matches(parent: Object3D, parts: readonly Object3D[]) {
  return parts.length > 0 && parts.length === parent.children.length &&
    new Set(parts).size === parts.length && parts.every(part => part.parent === parent);
}

const key = (corner: Corner) => (corner.steers ? 0 : 2) + (corner.left ? 0 : 1);

/**
 * Opt-in bridge for an already fitted four-corner assembly. Pass the solver's
 * mount order and the independently matched render objects. The caller owns
 * model identity, hardware fit and the choice of a single writer per frame.
 * Bind at rest. Nothing here moves body panels or modifies source geometry.
 */
export function bindWheelView(solver: Solver, mounts: readonly Corner[], views: readonly Assembly[]) {
  if (mounts.length !== 4 || views.length !== 4 || solver.hubs.length !== 4 ||
      new Set(solver.hubs).size !== 4 || new Set(mounts.map(key)).size !== 4 ||
      new Set(views.flatMap(v => [v.pivot, v.spin, v.brake])).size !== 12) {
    throw new RangeError("Incomplete wheel assembly");
  }
  const links = mounts.map((mount, i) => {
    const view = views.find(v => key(v.definition) === key(mount));
    if (!view) throw new RangeError("Missing wheel corner");
    const { pivot, spin, brake } = view;
    const parent = pivot.parent;
    if (!parent || spin.parent !== pivot || brake.parent !== pivot ||
        !matches(spin, view.rollingParts) || !matches(brake, view.brakeParts) ||
        !pivot.matrixAutoUpdate || !spin.matrixAutoUpdate ||
        !pivot.position.toArray().every(Number.isFinite)) {
      throw new RangeError("Invalid wheel hierarchy");
    }
    return {
      pivot, spin, brake, parent, hub: solver.hubs[i], phase: 0, next: 0,
      center: pivot.position.clone(), rest: pivot.quaternion.clone(), spinRest: spin.quaternion.clone(),
      brakeParts: view.brakeParts.slice(), rollingParts: view.rollingParts.slice(),
    };
  });

  function reset() {
    solver.reset();
    for (const link of links) {
      link.phase = 0;
      link.pivot.position.copy(link.center);
      link.pivot.quaternion.copy(link.rest);
      link.spin.quaternion.copy(link.spinRest);
    }
    return false;
  }

  function sample(frame: Frame, seconds: number) {
    if (!Number.isFinite(seconds) || seconds < 0 || !solver.sample(frame)) return reset();
    const dt = Math.min(seconds, .05);
    // Validate the whole update before touching any render transform.
    for (const link of links) {
      const { pivot, spin, brake, hub, brakeParts, rollingParts } = link;
      if (pivot.parent !== link.parent || spin.parent !== pivot || brake.parent !== pivot ||
          !pivot.matrixAutoUpdate || !spin.matrixAutoUpdate ||
          brake.children.length !== brakeParts.length || spin.children.length !== rollingParts.length ||
          !Number.isFinite(hub.travel) || !Number.isFinite(hub.speed) ||
          !(Math.abs(hub.rotation.lengthSq() - 1) < 1e-6)) return reset();
      for (const part of brakeParts) if (part.parent !== brake) return reset();
      for (const part of rollingParts) if (part.parent !== spin) return reset();
      link.next = MathUtils.euclideanModulo(link.phase + hub.speed * dt, Math.PI * 2);
      if (!Number.isFinite(link.next)) return reset();
    }
    for (const link of links) {
      const { pivot, spin, hub, center } = link;
      // The solver may use an axle-local reference. Preserve the model's
      // authored track and wheelbase and apply relative travel exactly once.
      pivot.position.copy(center);
      pivot.position.y += hub.travel;
      pivot.quaternion.copy(hub.rotation).multiply(link.rest);
      link.phase = link.next;
      spin.quaternion.copy(link.spinRest);
      spin.rotateX(link.phase);
    }
    return true;
  }
  return { sample, reset };
}
