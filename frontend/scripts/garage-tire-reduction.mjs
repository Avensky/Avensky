import { BufferAttribute, BufferGeometry } from "three";
import { MeshoptSimplifier } from "meshoptimizer";

// Build the candidate once offline. Keep the donor buffers read-only and
// remap every attribute with the same vertex map, including UVs and normals.
export async function reduceTire(geometry, triangleTarget = 5200) {
  if (!geometry.index || geometry.groups.length || Object.keys(geometry.morphAttributes).length)
    throw Error("Expected one static indexed tire primitive");
  await MeshoptSimplifier.ready;
  const position = geometry.getAttribute("position");
  const xyz = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    xyz[3*i] = position.getX(i);
    xyz[3*i+1] = position.getY(i);
    xyz[3*i+2] = position.getZ(i);
  }
  const indices = new Uint32Array(geometry.index.array);
  const [out, relativeError] = MeshoptSimplifier.simplify(
    indices, xyz, 3, Math.min(indices.length, triangleTarget * 3), .003);
  if (!out.length || !Number.isFinite(relativeError)) throw Error("Invalid simplification");
  const oldIds = [], remap = new Int32Array(position.count).fill(-1);
  for (let i = 0; i < out.length; i++) {
    const id = out[i];
    if (remap[id] < 0) { remap[id] = oldIds.length; oldIds.push(id); }
    out[i] = remap[id];
  }
  const reduced = new BufferGeometry();
  reduced.setIndex(new BufferAttribute(oldIds.length < 65535 ? new Uint16Array(out) : out, 1));
  for (const [name, attr] of Object.entries(geometry.attributes)) {
    const stride = attr.isInterleavedBufferAttribute ? attr.data.stride : attr.itemSize;
    const offset = attr.isInterleavedBufferAttribute ? attr.offset : 0;
    const target = new attr.array.constructor(oldIds.length * attr.itemSize);
    for (const [i, id] of oldIds.entries()) {
      const start = offset + id * stride;
      target.set(attr.array.subarray(start, start + attr.itemSize), i * attr.itemSize);
    }
    reduced.setAttribute(name, new BufferAttribute(target, attr.itemSize, attr.normalized));
  }
  return { reduced, relativeError };
}

export function bufferBytes(geometry) {
  const arrays = [geometry.index, ...Object.values(geometry.attributes)].filter(Boolean);
  return [...new Set(arrays.map(attr => attr.array.buffer))].reduce((n, buffer) => n + buffer.byteLength, 0);
}
