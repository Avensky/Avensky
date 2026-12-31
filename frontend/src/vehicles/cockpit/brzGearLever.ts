import { BufferAttribute, DynamicDrawUsage, type InterleavedBuffer, Matrix4, Mesh, Quaternion, Vector3, type Object3D } from "three";

// Both levers share a single mesh with the center tunnel. Work in the car's
// measured frame, flex only the boot collars and keep both grips rigid.
const pivot = new Vector3(.0025, .451, .232);
export const BRZ_NEUTRAL_KNOB = [.0025, .565, .222] as const;
const knob = new Vector3(...BRZ_NEUTRAL_KNOB);
const hinge = new Vector3(.081, .439, -.099);
const handle = new Vector3(.081, .512, .140);
const axle = new Vector3(1, 0, 0), forwardAxis = new Vector3(0, 0, 1);
const levers = new Map<string, (left: number, forward: number, pull: number, brakeGrip: number) => Vector3 | undefined>();

export const brzHandbrakeAngle = (pull: number) => -.37 * pull;

export function moveBrzGearLever(player: string, left: number, forward: number, pull = 0, brakeGrip = 0) {
  return levers.get(player)?.(left, forward, pull, brakeGrip);
}

function prepareLeverGeometry(root: Object3D, mesh: Mesh) {
  const source = mesh.geometry;
  const position = source.getAttribute("position");
  if (position?.count !== 9793) return;
  mesh.updateWorldMatrix(true, false);
  const toCar = new Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  const fromCar = toCar.clone().invert();
  const part = (center: Vector3) => ({
    origin: center.clone().applyMatrix4(fromCar), slots: [] as number[], weights: [] as number[],
  });
  const shifter = part(pivot), cable = part(hinge), point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(toCar);
    if (point.y > pivot.y && Math.abs(point.x - pivot.x) <= .036 && point.z >= .19 && point.z <= .27) {
      shifter.slots.push(i);
      shifter.weights.push(Math.min(1, (point.y - pivot.y) / .033));
    } else if (point.y > .442 && Math.abs(point.x - hinge.x) <= .029 && point.z > -.101 && point.z < .218) {
      // Beyond the boot, the grip and its button start at 484 mm. The
      // 446–449 mm ledge directly below them belongs to the fixed tunnel.
      if (point.z > .070 && point.y < .477) continue;
      cable.slots.push(i);
      cable.weights.push(Math.min(1, (point.y - .442) / .035));
    }
  }
  if (!shifter.slots.length) return;
  const geometry = source.clone();
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += .13;
  geometry.boundingBox?.expandByScalar(.13);
  mesh.geometry = geometry;
  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(toCar));
  const inverse = rotation.clone().invert(), local = new Quaternion(), flex = new Quaternion();
  const buffers = new Set<BufferAttribute | InterleavedBuffer>();
  const attributes = ["position", "normal", "tangent"].flatMap(name => {
    const input = source.getAttribute(name), output = geometry.getAttribute(name);
    if (!input || !output) return [];
    const buffer = output instanceof BufferAttribute ? output : output.data;
    buffer.setUsage(DynamicDrawUsage);
    buffers.add(buffer);
    return [{ name, input, output }];
  });
  function rotate({ origin, slots, weights }: typeof shifter, turn: Quaternion) {
    local.copy(inverse).multiply(turn).multiply(rotation);
    for (let s = 0; s < slots.length; s++) {
      const i = slots[s], spin = weights[s] === 1 ? local : flex.identity().slerp(local, weights[s]);
      for (const { name, input, output } of attributes) {
        point.fromBufferAttribute(input, i);
        if (name === "position") point.sub(origin);
        point.applyQuaternion(spin);
        if (name === "position") point.add(origin);
        output.setXYZ(i, point.x, point.y, point.z);
      }
    }
  }
  return {
    apply(gear: Quaternion | undefined, pull: Quaternion | undefined) {
      if (gear) rotate(shifter, gear);
      if (pull) rotate(cable, pull);
      // Keep a single dirty interval, even if an offscreen tunnel isn't
      // uploaded until several separate lever movements have completed.
      const first = Math.min(gear ? shifter.slots[0] : Infinity, pull ? cable.slots[0] ?? Infinity : Infinity);
      const last = Math.max(gear ? shifter.slots.at(-1)! : -1, pull ? cable.slots.at(-1) ?? -1 : -1);
      if (first > last) return;
      for (const buffer of buffers) {
        const stride = buffer instanceof BufferAttribute ? buffer.itemSize : buffer.stride;
        const pending = buffer.updateRanges[0];
        const begin = Math.min(first * stride, pending?.start ?? Infinity);
        const end = Math.max((last + 1) * stride, pending ? pending.start + pending.count : 0);
        buffer.clearUpdateRanges();
        buffer.addUpdateRange(begin, end - begin);
        buffer.needsUpdate = true;
      }
    },
    dispose() {
      if (mesh.geometry === geometry) mesh.geometry = source;
      geometry.dispose();
    },
  };
}

/** Bind only the local vehicle instance. Reaching for the resting knob
 * alone doesn't clone or upload the console geometry. */
export function prepareBrzGearLever(root: Object3D, player: string) {
  const mesh = root.getObjectByName("Mesh117_black1_0");
  if (!(mesh instanceof Mesh)) return;
  const turn = new Quaternion(), roll = new Quaternion(), lift = new Quaternion();
  const gear = knob.clone(), brake = handle.clone(), target = knob.clone();
  let geometry: ReturnType<typeof prepareLeverGeometry>, lastLeft = 0, lastForward = 0, lastPull = 0;
  const update = (left: number, forward: number, pull: number, brakeGrip: number) => {
    const changeGear = lastLeft !== left || lastForward !== forward, changeBrake = lastPull !== pull;
    if (changeGear || changeBrake) {
      geometry ??= prepareLeverGeometry(root, mesh);
      if (!geometry) return;
      if (changeGear) {
        turn.setFromAxisAngle(axle, .215 * forward).multiply(roll.setFromAxisAngle(forwardAxis, -.20 * left));
        gear.copy(knob).sub(pivot).applyQuaternion(turn).add(pivot);
        lastLeft = left; lastForward = forward;
      }
      if (changeBrake) {
        lift.setFromAxisAngle(axle, brzHandbrakeAngle(pull));
        brake.copy(handle).sub(hinge).applyQuaternion(lift).add(hinge);
        lastPull = pull;
      }
      geometry.apply(changeGear ? turn : undefined, changeBrake ? lift : undefined);
    }
    return target.lerpVectors(gear, brake, brakeGrip);
  };
  levers.set(player, update);
  return { dispose() {
    if (levers.get(player) === update) levers.delete(player);
    geometry?.dispose();
  } };
}
