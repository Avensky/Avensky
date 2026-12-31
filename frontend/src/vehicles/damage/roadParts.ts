import { mountHoodStrap } from "./hoodStrap.ts";
import { HOOD_TIED, HOOD_TOSSED, isRoadPartMask } from "../../net/compactSnapshot.ts";
import type { WheelSnapshot } from "../../store/session/networkStore";
import { Box3, Group, Matrix4, Mesh, Plane, Quaternion, Vector3, type Object3D } from "three";

// Wire order, two bits per part. Only the server decides the damage state.
const shift = { left: 0, right: 2, front: 4, rear: 6, leftDoor: 8, rightDoor: 10, hood: 12 };
export type RoadPartKey = keyof typeof shift;
export type RoadPartBindings = Partial<Record<RoadPartKey, readonly Object3D[]>>;
export type RoadGround = number | readonly WheelSnapshot[];

type Poses = Partial<Record<RoadPartKey, Matrix4 | undefined>>;
const doorFor = { left: "leftDoor", right: "rightDoor" } as const;
const mirrorFor = { leftDoor: "left", rightDoor: "right" } as const;
function status(value: number, key: RoadPartKey) { return (value >> shift[key]) & 3; }

export function isRoadPartDetached(value: number | undefined, key: RoadPartKey) {
  if (!isRoadPartMask(value)) return false;
  // The server retains independent mirror wear when its door is missing.
  return status(value, key) === 3 ||
    ((key === "left" || key === "right") && status(value, doorFor[key]) === 3);
}

// A shared cap across every local and remote car in this scene. Once full,
// additional breaks still remove their original part, without emitting debris.
const active = new WeakMap<Object3D, Set<Group>>();
const limit = 8;
const lifetime = 3.8;
const gravity = 9.81;

// A reversible mounted hood skin inherits its original bound mesh's pose,
// but the stock rig must still measure the original hinge. Use explicit
// in-memory registration, not GLB userData or names. The real release fit
// still includes mounted visual children for debris and overall bounds.
const hoodHingeAccessories = new WeakSet<Mesh>();
export function registerHoodHingeAccessory(mesh: Mesh) {
  hoodHingeAccessories.add(mesh);
}

function fit(root: Object3D, objects: readonly Object3D[], door?: Matrix4, local?: Matrix4, stockHoodHinge = false) {
  root.updateWorldMatrix(true, false);
  // Keep the box in the panel's axes. Measuring an open door against body
  // axes would count the swing as thickness when the door lands flat.
  const frame = root.matrixWorld.clone();
  if (door) frame.multiply(door);
  if (local) frame.multiply(local);
  const inverse = frame.clone().invert();
  const bounds = new Box3(), point = new Vector3(), transform = new Matrix4();
  // Measure only on a transition. A split assembly may retain vertex buffers
  // spanning the entire vehicle, so honor the actual triangle index.
  const meshes: Mesh[] = [];
  let rearLow = Infinity, rearHigh = -Infinity;
  for (const object of objects) object.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh) || mesh.type !== "Mesh") return;
    if (stockHoodHinge && mesh !== object && hoodHingeAccessories.has(mesh)) return;
    mesh.updateWorldMatrix(true, false);
    transform.multiplyMatrices(inverse, mesh.matrixWorld);
    const geometry = mesh.geometry, p = geometry.getAttribute("position"), index = geometry.index;
    if (!p) return;
    meshes.push(mesh);
    const { start, count } = geometry.drawRange;
    const end = Math.min(index?.count ?? p.count, start + count);
    for (let i = start; i < end; ++i) {
      point.fromBufferAttribute(p, index?.getX(i) ?? i).applyMatrix4(transform);
      // A sloping hood's cowl sits well above the center of its bounding box.
      if (point.z < bounds.min.z - 1e-5) rearLow = rearHigh = point.y;
      else if (point.z <= bounds.min.z + 1e-5) {
        rearLow = Math.min(rearLow, point.y);
        rearHigh = Math.max(rearHigh, point.y);
      }
      bounds.expandByPoint(point);
    }
  });
  return { bounds, meshes, frame, rearHeight: (rearLow + rearHigh) * .5 };
}

// Keep the source hierarchy. The cockpit can still move its door parent,
// and mounted children such as plates inherit the panel transform once.
function mount(root: Object3D, objects: readonly Object3D[]) {
  root.updateWorldMatrix(true, false);
  const inverse = root.matrixWorld.clone().invert();
  const nodes = objects.filter(o => o.parent).map(mesh => {
    mesh.updateWorldMatrix(true, false);
    const into = mesh.parent!.matrixWorld.clone().invert().multiply(root.matrixWorld);
    const from = inverse.clone().multiply(mesh.matrixWorld);
    return { mesh, rest: mesh.matrix.clone(), auto: mesh.matrixAutoUpdate, into, from };
  });
  return {
    pose(local?: Matrix4, door?: Matrix4) {
      for (const { mesh, into, from } of nodes) {
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(into);
        if (door) mesh.matrix.multiply(door);
        if (local) mesh.matrix.multiply(local);
        mesh.matrix.multiply(from);
        mesh.matrixWorldNeedsUpdate = true;
      }
    },
    restore() {
      for (const { mesh, rest, auto } of nodes) {
        mesh.matrix.copy(rest);
        mesh.matrixAutoUpdate = auto;
        mesh.matrixWorldNeedsUpdate = true;
      }
    },
  };
}

function hinge(root: Object3D, objects: readonly Object3D[], key: RoadPartKey, sign: number) {
  const { bounds, rearHeight } = fit(root, objects, undefined, undefined, key === "hood");
  if (bounds.isEmpty()) return;
  const pivot = bounds.getCenter(new Vector3());
  const door = key === "leftDoor" || key === "rightDoor";
  const mirror = key === "left" || key === "right";
  if (door) pivot.z = bounds.max.z;
  else if (key === "hood") pivot.set(pivot.x, rearHeight, bounds.min.z);
  else pivot.x = mirror && sign < 0 ? bounds.max.x : bounds.min.x;
  // Low splitters have much less room to sag than stock bumper skins.
  const sag = Math.max(0, Math.min(.056, (bounds.min.y - .01) / Math.max(.1, bounds.max.x - bounds.min.x)));
  const joint = new Matrix4().makeTranslation(pivot);
  const inverse = joint.clone().invert(), pose = new Matrix4(), tilt = new Matrix4();
  return (amount: number) => {
    if (key === "hood") pose.makeRotationX(-amount);
    else if (door) pose.makeRotationY(-sign * .64 * amount);
    else {
      pose.makeRotationY(sign * amount * (mirror ? 1 : -.045));
      pose.multiply(tilt.makeRotationZ(-amount * (mirror ? sign * .30 : sag)));
    }
    return pose.premultiply(joint).multiply(inverse);
  };
}

// Freeze the road under this car at release. The chassis can pitch under
// braking and roll in turns even on a level road.
function roadPlane(root: Object3D, ground?: RoadGround) {
  const origin = new Vector3().setFromMatrixPosition(root.matrixWorld);
  const flat = new Plane(new Vector3(0, 1, 0), -origin.y);
  if (typeof ground === "number") {
    if (Number.isFinite(ground)) flat.constant = -ground;
    return flat;
  }
  const up = new Vector3().setFromMatrixColumn(root.matrixWorld, 1).normalize();
  if (!ground?.length || !Array.isArray(ground) || up.y < .6) return flat;
  const normal = new Vector3(), center = new Vector3(), feet: Vector3[] = [];
  let contacts = 0;
  // The server supplies exact points and normals only for sliding tires.
  // Otherwise project wheel centers down the struts by their tire radii.
  for (const id of ["fl", "fr", "rr", "rl"]) {
    const wheel: WheelSnapshot | undefined = ground.find(w => w?.id === id);
    if (wheel?.grounded !== true) continue;
    const hit = wheel.tire_contact;
    if (Array.isArray(hit) && hit.length >= 6 && hit.every(Number.isFinite)) {
      const point = new Vector3().fromArray(hit);
      const n = new Vector3().fromArray(hit, 3).normalize();
      if (point.distanceToSquared(origin) < 16 && n.y > .65 && n.dot(up) > .8) {
        center.add(point);
        normal.add(n);
        ++contacts;
        continue;
      }
    }
    if (!Array.isArray(wheel.position) || !wheel.position.every(Number.isFinite) ||
        typeof wheel.radius !== "number" || !(wheel.radius >= .1 && wheel.radius <= 1)) continue;
    const foot = new Vector3().fromArray(wheel.position).addScaledVector(up, -wheel.radius);
    if (foot.distanceToSquared(origin) < 16) feet.push(foot);
  }
  if (contacts) center.divideScalar(contacts);
  else {
    if (feet.length < 3) return flat;
    // Cross the diagonals in wheel order, or two edges for three tires.
    const [a, b, c, d = a] = feet;
    normal.subVectors(d, b).cross(new Vector3().subVectors(c, a));
    if (normal.lengthSq() < .1) return flat;
    if (normal.y < 0) normal.negate();
    for (const foot of feet) center.add(foot);
    center.divideScalar(feet.length);
  }
  normal.normalize();
  const plane = new Plane().setFromNormalAndCoplanarPoint(normal, center);
  if (normal.y < .65 || normal.dot(up) < .8 || Math.abs(plane.distanceToPoint(origin)) > .8) return flat;
  return plane;
}

function release(scene: Object3D, root: Object3D, objects: readonly Object3D[], key: RoadPartKey,
  sign: number, poses: Poses, ground?: RoadGround, hood?: number, speed = 0, previousOrigin?: Vector3) {
  const mirror = key === "left" || key === "right";
  const door = key === "leftDoor" || key === "rightDoor";
  const pool = active.get(scene) ?? new Set<Group>();
  if (pool.size >= limit && key !== "hood") return;
  const { bounds, meshes, frame } = fit(root, objects, mirror ? poses[doorFor[key]] : undefined, poses[key]);
  if (bounds.isEmpty()) return;
  const plane = roadPlane(root, ground), normal = plane.normal;
  const slopeGravity = gravity * Math.hypot(normal.x, normal.z);
  const group = new Group();
  group.name = "road-debris-" + key;
  group.userData.hudSightTransparent = true;
  bounds.getCenter(group.position).applyMatrix4(frame);
  group.quaternion.setFromRotationMatrix(new Matrix4().extractRotation(frame));
  group.updateMatrix();
  const inverse = group.matrix.clone().invert();
  for (const mesh of meshes) {
    // Reuse the mounted finish and buffers. Never copy cameras, callbacks,
    // animation state or controls, and never dispose source-owned resources.
    const piece = new Mesh(mesh.geometry, mesh.material);
    piece.name = mesh.name;
    piece.renderOrder = mesh.renderOrder;
    piece.layers.mask = mesh.layers.mask;
    piece.matrixAutoUpdate = false;
    piece.matrix.multiplyMatrices(inverse, mesh.matrixWorld);
    piece.raycast = () => {};
    group.add(piece);
  }
  if (!group.children.length) return;
  // A pileup can fill the pool before the hood clears the windshield.
  // Recycle the oldest smaller fragment first, within the same scene cap.
  if (pool.size >= limit) {
    const oldest = [...pool].find(item => item.name !== "road-debris-hood") ?? pool.values().next().value;
    if (oldest) {
      oldest.removeFromParent();
      pool.delete(oldest);
    }
  }
  scene.add(group);
  active.set(scene, pool);
  pool.add(group);
  const size = bounds.getSize(new Vector3()).multiplyScalar(.5);
  // One box per mirror/door/hood, three joined boxes per bumper cover.
  // Project their half-extents onto the road normal.
  const boxes = key !== "front" && key !== "rear" ? [[0, 0, size.x, size.z]] : [
    [0, sign * size.z * .62, size.x * .72, size.z * .38],
    ...[-1, 1].map(side => [side * size.x * .86, 0, size.x * .14, size.z]),
  ];
  const velocity = new Vector3(), spin = new Vector3();
  const tossed = key === "hood" && hood === HOOD_TOSSED;
  const momentum = Number.isFinite(speed) ? Math.min(100, Math.max(0, speed)) : 0;
  if (mirror) {
    velocity.set(sign * 1.1, 0, -.6); spin.set(6, -sign * 3, sign * 4);
  } else if (door) {
    velocity.set(sign * 3.5, 0, -1.2); spin.set(.3, -sign * 1.4, -sign * 3.7);
  } else if (tossed) {
    // From the stationary car, cast the panel sideways, clear of the nose.
    velocity.set(4.2, 2.5, .95); spin.set(-1.4, 1, 3.2);
  } else if (key === "hood") {
    // Keep the car's momentum. Wind pulls the panel up and aft relative to
    // the moving cowl, then drag sheds speed as it tumbles in world space.
    velocity.set(.55, 5.6 + momentum * .035, -5.8);
    spin.set(-4.4, .6, .35);
  } else {
    velocity.set(.18, 0, sign * 3.15); spin.set(sign * 2.4, .3, .2);
  }
  const forward = new Vector3().setFromMatrixColumn(root.matrixWorld, 2).projectOnPlane(normal);
  if (forward.lengthSq() < 1e-8) forward.set(0, 0, 1).projectOnPlane(normal);
  forward.normalize();
  const lateral = new Vector3().crossVectors(normal, forward);
  const rest = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(lateral, normal, forward));
  if (key !== "hood") velocity.y = mirror ? .65 : 1.4;
  velocity.applyQuaternion(rest);
  if (key === "hood" && !tossed && momentum) {
    // Telemetry is unsigned. Use body travel to keep slides and reversing
    // cars from flinging a panel in the wrong direction.
    const travel = previousOrigin && new Vector3().setFromMatrixPosition(root.matrixWorld)
      .sub(previousOrigin).projectOnPlane(normal);
    velocity.addScaledVector(travel && travel.lengthSq() > 1e-6 ? travel.normalize() : forward, momentum);
  }
  if (door) rest.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -sign * Math.PI / 2));
  if (key === "front" || key === "rear")
    rest.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), sign * Math.PI / 2));
  let age = 0, settled = false, contact = false;
  function dispose() {
    group.removeFromParent();
    pool.delete(group);
  }
  return {
    dispose,
    update(dt: number) {
      age += dt;
      if (!pool.has(group) || age >= lifetime) { dispose(); return false; }
      // Bound catch-up work after a suspended tab. The contact plane is
      // sampled once at release so the piece can't follow its departing car.
      for (let left = Math.min(dt, .1); left > 0 && !settled; left -= 1 / 90) {
        const step = Math.min(left, 1 / 90);
        if (key === "hood" && !contact) velocity.multiplyScalar(1 / (1 + .042 * velocity.length() * step));
        velocity.y -= gravity * step;
        group.position.addScaledVector(velocity, step);
        group.rotateX(spin.x * step).rotateY(spin.y * step).rotateZ(spin.z * step);
        // Damp the tumble after the first bounce, letting the broad face
        // settle against the road instead of balancing on a box corner.
        if (contact) {
          spin.multiplyScalar(Math.exp(-9 * step));
          group.quaternion.slerp(rest, 1 - Math.exp(-13 * step));
        }
        group.updateMatrix();
        const m = group.matrix.elements;
        const nx = m[0] * normal.x + m[1] * normal.y + m[2] * normal.z;
        const ny = m[4] * normal.x + m[5] * normal.y + m[6] * normal.z;
        const nz = m[8] * normal.x + m[9] * normal.y + m[10] * normal.z;
        let low = Infinity;
        for (const [x, z, hx, hz] of boxes)
          low = Math.min(low, nx * x + nz * z - Math.abs(nx) * hx - Math.abs(ny) * size.y - Math.abs(nz) * hz);
        const clearance = plane.distanceToPoint(group.position) + low;
        if (clearance < 0) {
          group.position.addScaledVector(normal, -clearance);
          const speed = velocity.dot(normal);
          if (speed > 0) continue;
          contact = true;
          velocity.addScaledVector(normal, -speed);
          // Friction must absorb the downhill component of gravity on
          // contact or even a shallow slope will keep a panel sliding.
          const slide = velocity.length(), grip = slopeGravity * step;
          velocity.multiplyScalar(slide > grip ? (1 - grip / slide) * Math.exp(-11 * step) : 0);
          velocity.addScaledVector(normal, -.26 * speed);
          settled = (velocity.lengthSq() < .001 && spin.lengthSq() < .001 &&
            Math.abs(group.quaternion.dot(rest)) > .99999);
        }
      }
      return true;
    },
  };
}

function bind(root: Object3D, scene: Object3D, key: RoadPartKey, bindings: RoadPartBindings, poses: Poses) {
  const objects = bindings[key]!;
  const sign = key === "left" || key === "front" || key === "leftDoor" ? 1 : -1;
  const parentDoor = key === "left" || key === "right" ? doorFor[key] : undefined;
  const mountedMirror = key === "leftDoor" || key === "rightDoor" ? mirrorFor[key] : undefined;
  const visibility = objects.map(object => object.visible);
  let joint: ReturnType<typeof hinge>, debris: ReturnType<typeof release>;
  let mounted: ReturnType<typeof mount> | undefined;
  let state = 0, age = 0, hidden = false;
  let hoodAngle = 0, removeStrap: ReturnType<typeof mountHoodStrap>;
  let previousOrigin: Vector3 | undefined;
  function restore() {
    mounted?.restore();
    mounted = undefined;
    if (hidden) objects.forEach((object, i) => { object.visible = visibility[i]; });
    hidden = false;
  }
  return {
    reset() {
      restore();
      poses[key] = undefined;
      joint = undefined;
      debris?.dispose();
      debris = undefined;
      state = 0;
      hoodAngle = 0;
      previousOrigin = undefined;
      removeStrap?.();
      removeStrap = undefined;
    },
    // Capture all releases before hiding or changing the pose of any part.
    update(value: number, previous: number | undefined, dt: number, ground?: RoadGround, hood?: number, speed?: number) {
      const next = status(value, key);
      if (next !== state) {
        debris?.dispose();
        debris = undefined;
        if (next === 3 && previous !== undefined && !isRoadPartDetached(previous, key)) {
          const carried = mountedMirror && status(value, mountedMirror) !== 3 && bindings[mountedMirror];
          debris = release(scene, root, carried ? [...objects, ...carried] : objects, key, sign, poses, ground, hood, speed, previousOrigin);
        }
        state = next;
        age = previous === undefined ? 1 : 0;
      }
      if (key === "hood") {
        if (state === 2 && speed) {
          previousOrigin ??= new Vector3();
          root.getWorldPosition(previousOrigin);
        } else previousOrigin = undefined;
        if (state !== 2 || hood !== HOOD_TIED) {
          removeStrap?.();
          removeStrap = undefined;
        }
        const target = state === 2 && hood && hood < HOOD_TIED ? hood * Math.PI / 180 : 0;
        // Start late joiners exactly at the current pose. Ease quantized
        // snapshots between frames without simulating a second latch.
        hoodAngle = previous === undefined || hood === HOOD_TIED || state !== 2
          ? target : hoodAngle + (target - hoodAngle) * (1 - Math.exp(-24 * dt));
      }
      if (debris && !debris.update(dt)) debris = undefined;
      age += dt;
    },
    pose(value: number, hood?: number) {
      if (state === 3 || (parentDoor && bindings[parentDoor]?.length && status(value, parentDoor) === 3)) {
        poses[key] = undefined;
        if (!hidden) restore();
        hidden = true;
        for (const object of objects) object.visible = false;
        return;
      }
      if (hidden) restore();
      const door = parentDoor && poses[parentDoor];
      const flex = state === 1 && age < .38;
      let local: Matrix4 | undefined;
      // Measure a carried mirror before the first door offset is applied.
      if (door || flex || state === 2) joint ??= hinge(root, objects, key, sign);
      if (state === 2 && key === "hood") {
        local = joint?.(hoodAngle);
      } else if (flex || state === 2) {
        const wobble = age < 1 ? Math.sin(14 * age) * Math.exp(-5 * age) : 0;
        const amount = flex ? Math.sin(Math.PI * age / .38) * Math.exp(-2 * age) : .85 + .28 * wobble;
        if (key === "hood") hoodAngle = .57 * amount;
        local = joint?.(key === "hood" ? hoodAngle : amount);
      }
      poses[key] = local;
      if (local || door) {
        mounted ??= mount(root, objects);
        mounted.pose(local, door);
      } else if (mounted) restore();
      if (key === "hood" && state === 2 && hood === HOOD_TIED && !removeStrap && joint) {
        const { meshes, bounds } = fit(root, objects);
        removeStrap = mountHoodStrap(root, meshes, bounds) ?? (() => {});
      }
    },
  };
}

/** root is the aligned vehicle visual in metres (+Z forward, +X left).
 * Pass undefined between sessions, and 0 for a live undamaged vehicle. */
export function createRoadParts(root: Object3D, bindings: RoadPartBindings, scene: Object3D) {
  // Mount doors before their mirrors regardless of caller insertion order.
  const keys: RoadPartKey[] = ["leftDoor", "rightDoor", "left", "right", "front", "rear", "hood"];
  const poses: Poses = {};
  const parts = keys.filter(key => bindings[key]?.length).map(key => bind(root, scene, key, bindings, poses));
  let previous: number | undefined, disposed = false;
  function reset() {
    for (const part of parts) part.reset();
    previous = undefined;
  }
  return {
    update(value: number | undefined, dt: number, ground?: RoadGround, hood?: number, speed?: number) {
      if (disposed || (value === 0 && previous === 0)) return;
      if (!isRoadPartMask(value)) {
        if (previous !== undefined) reset();
        return;
      }
      const delta = Number.isFinite(dt) && dt > 0 ? dt : 0;
      for (const part of parts) part.update(value, previous, delta, ground, hood, speed);
      for (const part of parts) part.pose(value, hood);
      previous = value;
    },
    dispose() { if (!disposed) reset(); disposed = true; },
  };
}
