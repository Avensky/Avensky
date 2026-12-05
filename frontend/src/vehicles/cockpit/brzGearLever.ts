import { BufferAttribute, DynamicDrawUsage, type InterleavedBuffer, Matrix4, Mesh, Quaternion, Vector3, type Object3D } from "three";

// The boot, knob, parking brake and the entire center tunnel share a single
// material and mesh in the showroom BRZ. Keep them in one draw. The rubber
// gaiter flexes at its base while the shaft and knob rotate as a rigid unit.
const pivot = new Vector3(.0025, .451, .232);
const knob = new Vector3(.0025, .565, .222);
const axle = new Vector3(1, 0, 0), forwardAxis = new Vector3(0, 0, 1);
const levers = new Map<string, (left: number, forward: number) => Vector3 | undefined>();

export function moveBrzGearLever(player: string, left: number, forward: number) {
  return levers.get(player)?.(left, forward);
}

function prepareLeverGeometry(root: Object3D, mesh: Mesh) {
  const source = mesh.geometry;
  const position = source.getAttribute("position");
  if (position?.count !== 9793) return;
  mesh.updateWorldMatrix(true, false);
  const toCar = new Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  const fromCar = toCar.clone().invert(), origin = pivot.clone().applyMatrix4(fromCar);
  const point = new Vector3(), slots: number[] = [], weights: number[] = [];
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(toCar);
    if (point.y <= pivot.y || Math.abs(point.x - pivot.x) > .036 || point.z < .19 || point.z > .27) continue;
    slots.push(i);
    weights.push(Math.min(1, (point.y - pivot.y) / .033));
  }
  if (!slots.length) return;
  const geometry = source.clone();
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += .08;
  geometry.boundingBox?.expandByScalar(.08);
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
  return {
    apply(turn: Quaternion) {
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
      for (const buffer of buffers) {
        const stride = buffer instanceof BufferAttribute ? buffer.itemSize : buffer.stride;
        buffer.clearUpdateRanges();
        buffer.addUpdateRange(slots[0] * stride, (slots[slots.length - 1] + 1 - slots[0]) * stride);
        buffer.needsUpdate = true;
      }
    },
    dispose() {
      if (mesh.geometry === geometry) mesh.geometry = source;
      geometry.dispose();
    },
  };
}

/** Bind only the local vehicle instance. Automatic driving keeps the authored
 * geometry until the first manual selection, even while telemetry shifts. */
export function prepareBrzGearLever(root: Object3D, player: string) {
  const mesh = root.getObjectByName("Mesh117_black1_0");
  if (!(mesh instanceof Mesh)) return;
  const turn = new Quaternion(), roll = new Quaternion(), target = knob.clone();
  let geometry: ReturnType<typeof prepareLeverGeometry>, lastLeft = 0, lastForward = 0;
  const update = (left: number, forward: number) => {
    if (lastLeft === left && lastForward === forward) return target;
    geometry ??= prepareLeverGeometry(root, mesh);
    if (!geometry) return;
    lastLeft = left; lastForward = forward;
    turn.setFromAxisAngle(axle, .215 * forward).multiply(roll.setFromAxisAngle(forwardAxis, -.20 * left));
    geometry.apply(turn);
    return target.copy(knob).sub(pivot).applyQuaternion(turn).add(pivot);
  };
  levers.set(player, update);
  return { dispose() {
    if (levers.get(player) === update) levers.delete(player);
    geometry?.dispose();
  } };
}
