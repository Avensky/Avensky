// Compare logical arrays, not buffer offsets. Both files have already been
// pinned and hashed. This second check runs on the actual delivered GLBs.
type View = { buffer: number; byteLength: number; byteOffset?: number; byteStride?: number; target?: number };
type Accessor = { bufferView: number; count: number; byteOffset?: number; componentType: number;
  type: string; normalized?: boolean; sparse?: unknown };
type Model = { buffers: { byteLength: number; uri?: string }[]; bufferViews: View[]; accessors: Accessor[];
  images: { bufferView: number; uri?: string }[];
  meshes: { primitives: { attributes: { POSITION: number }; indices: number; mode?: number }[] }[] };

export class GeometryFailure extends Error {}
export function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw new GeometryFailure(message);
}

function read(bytes: ArrayBuffer) {
  const header = new DataView(bytes);
  const end = 20 + header.getUint32(12, true), start = end + 8;
  ensure(header.getUint32(0, true) === 0x46546c67 && header.getUint32(4, true) === 2 &&
    header.getUint32(8, true) === bytes.byteLength && header.getUint32(16, true) === 0x4e4f534a &&
    start % 4 === 0 && start < bytes.byteLength && header.getUint32(end + 4, true) === 0x004e4942 &&
    header.getUint32(end, true) === bytes.byteLength - start, "Invalid GLB");
  const doc: Model = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, end - 20)));
  const size = doc.buffers[0].byteLength;
  ensure(doc.buffers.length === 1 && doc.buffers[0].uri === undefined &&
    size <= bytes.byteLength - start && bytes.byteLength - start - size < 4, "Invalid binary payload");
  const blocks = doc.bufferViews.map(view => {
    const offset = view.byteOffset ?? 0;
    ensure(view.buffer === 0 && offset >= 0 && offset % 4 === 0 && view.byteLength > 0 &&
      offset + view.byteLength <= size, "Invalid buffer range");
    return new Uint8Array(bytes, start + offset, view.byteLength);
  });
  return { doc, blocks };
}

const components: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const sizes: Record<number, number> = { 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

function stream(model: ReturnType<typeof read>, accessor: Accessor) {
  const block = model.blocks[accessor.bufferView], offset = accessor.byteOffset ?? 0;
  const width = sizes[accessor.componentType] * components[accessor.type];
  const stride = model.doc.bufferViews[accessor.bufferView].byteStride ?? width;
  ensure(!accessor.sparse && offset >= 0 && width > 0 && stride >= width && accessor.count > 0 &&
    offset + (accessor.count - 1) * stride + width <= block.length, "Invalid accessor");
  return { block, offset, stride, width };
}

function indices(row: ReturnType<typeof stream>, a: Accessor) {
  ensure(a.type === "SCALAR" && !a.normalized && row.stride === row.width &&
    (a.componentType === 5123 || a.componentType === 5125), "Unsupported index layout");
  const ArrayType = a.componentType === 5123 ? Uint16Array : Uint32Array;
  return new ArrayType(row.block.buffer, row.block.byteOffset + row.offset, a.count);
}

export function compareGeometry(original: ArrayBuffer, driving: ArrayBuffer) {
  const left = read(original), right = read(driving);
  const a = left.doc, b = right.doc;
  ensure(a.accessors.length === b.accessors.length && a.bufferViews.length === b.bufferViews.length,
    "Different accessor or view counts");
  const bounds = new Map<number, number>();
  for (const mesh of a.meshes) for (const p of mesh.primitives) {
    const count = a.accessors[p.attributes.POSITION].count;
    ensure((p.mode ?? 4) === 4 && a.accessors[p.indices].count % 3 === 0, "Expected indexed triangles");
    bounds.set(p.indices, Math.min(count, bounds.get(p.indices) ?? count));
  }
  let narrowed = 0, indexBytes = 0;
  for (const [i, source] of a.accessors.entries()) {
    const target = b.accessors[i], limit = bounds.get(i);
    ensure(source.count === target.count, "Element count changed");
    const l = stream(left, source), r = stream(right, target);
    if (limit !== undefined) {
      const x = indices(l, source), y = indices(r, target);
      for (let j = 0; j < x.length; j++) {
        if (x[j] !== y[j] || y[j] >= limit || (r.width === 2 && y[j] === 65535))
          throw new GeometryFailure("Triangle indices changed");
      }
      if (source.componentType !== target.componentType) {
        ensure(l.width === 4 && r.width === 2, "Unexpected index conversion");
        narrowed++;
        indexBytes += 2 * source.count;
        target.componentType = source.componentType;
      }
    } else {
      ensure(l.width === r.width && l.stride === r.stride, "Attribute layout changed");
      let x = l.offset, y = r.offset;
      for (let j = 0; j < source.count; j++, x += l.stride, y += r.stride) {
        for (let k = 0; k < l.width; k++) {
          if (l.block[x + k] !== r.block[y + k]) throw new GeometryFailure("Attribute or animation changed");
        }
      }
    }
    delete source.byteOffset;
    delete target.byteOffset;
  }
  const images = new Set(a.images.map(image => image.bufferView));
  for (const [i, view] of a.bufferViews.entries()) {
    const candidate = b.bufferViews[i];
    if (images.has(i) || (view.target !== 34962 && view.target !== 34963)) {
      const x = left.blocks[i], y = right.blocks[i];
      ensure(x.length === y.length, "Non-geometry size changed");
      for (let j = 0; j < x.length; j++) {
        if (x[j] !== y[j]) throw new GeometryFailure("Embedded data changed");
      }
    }
    delete view.byteOffset;
    delete candidate.byteOffset;
    candidate.byteLength = view.byteLength;
  }
  b.buffers[0].byteLength = a.buffers[0].byteLength;
  ensure(JSON.stringify(a) === JSON.stringify(b), "Scene, material or animation metadata changed");
  return { narrowed, indexBytes, accessors: a.accessors.length, images: a.images.length };
}
