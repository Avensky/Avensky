import { Box3, BufferGeometry, Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, Float32BufferAttribute, Mesh, Vector3, type Object3D } from "three";

// The "pedals_a1" node is empty. All three pads, their raised grip patterns
// and the fixed footrest live in one indexed mesh directly under VEHICLE_ROOT.
export const BRZ_PEDAL_MESH = "Mesh124_black1_0";

// Bounds in millimetres. Contacts are measured at the first tread intersection
// along +Z through the center of each pad, rather than halfway through its depth.
const pads = [
  { min: [180, 117, 741], max: [258, 315, 830], vertices: 129, triangles: 47, contact: [.219, .216, .777759] },
  { min: [306, 236, 770], max: [369, 315, 811], vertices: 106, triangles: 38, contact: [.337, .275, .783869] },
  { min: [420, 236, 770], max: [483, 315, 811], vertices: 106, triangles: 38, contact: [.451, .275, .783613] },
  { min: [535, 156, 787], max: [621, 328, 864], vertices: 176, triangles: 64 },
] as const;

// Each original raised grip is a rectangular decal. Use one small local
// cutout for round rubber inserts, without drawing each insert separately.
export function pedalTreadMask() {
  const size = 32, texels = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const radius = Math.hypot(x + .5 - size / 2, y + .5 - size / 2);
    texels[(y * size + x) * 4 + 3] = Math.max(0, Math.min(255, (size / 2 - 4 - radius) * 255));
  }
  const mask = new DataTexture(texels, size, size);
  mask.generateMipmaps = true;
  mask.minFilter = LinearMipmapLinearFilter;
  mask.magFilter = LinearFilter;
  mask.needsUpdate = true;
  return mask;
}

/** Return detached plates in vehicle axes. Each origin sits on the tread,
 * facing the driver (-Z) at the original inclination. The caller owns the
 * hinges. Keep the footrest on the original mesh and borrow its material. */
export function prepareBrzPedalGeometry(root: Object3D) {
  const car = root.getObjectByName("VEHICLE_ROOT");
  const mesh = car?.getObjectByName(BRZ_PEDAL_MESH);
  if (!(mesh instanceof Mesh) || mesh.parent !== car || mesh.constructor !== Mesh ||
      !mesh.visible || Array.isArray(mesh.material)) return;
  const source: BufferGeometry = mesh.geometry;
  const position = source.getAttribute("position"), index = source.index;
  if (!position || position.itemSize !== 3 || position.count !== 517 || index?.count !== 561 ||
      index.itemSize !== 1 || source.groups.length || Object.keys(source.morphAttributes).length ||
      source.drawRange.start !== 0 || source.drawRange.count !== Infinity ||
      !source.hasAttribute("normal") || Object.values(source.attributes).some(a => a.count !== position.count)) return;

  if (mesh.matrixAutoUpdate) mesh.updateMatrix();
  const parts = pads.map(() => ({ ids: [] as number[], indices: [] as number[], bounds: new Box3() }));
  const region = new Uint8Array(position.count), local = new Uint16Array(position.count);
  const v = new Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrix);
    if (!Number.isFinite(v.x + v.y + v.z)) return;
    const id = v.x < .28 ? 0 : v.x < .395 ? 1 : v.x < .505 ? 2 : 3;
    region[i] = id;
    local[i] = parts[id].ids.length;
    parts[id].ids.push(i);
    parts[id].bounds.expandByPoint(v);
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    const id = region[a];
    if (id === undefined || region[b] !== id || region[c] !== id) return;
    parts[id].indices.push(local[a], local[b], local[c]);
  }
  for (const [i, spec] of pads.entries()) {
    const { ids, indices, bounds } = parts[i];
    if (ids.length !== spec.vertices || indices.length !== spec.triangles * 3 ||
        bounds.min.distanceTo(v.fromArray(spec.min).multiplyScalar(.001)) > .001 ||
        bounds.max.distanceTo(v.fromArray(spec.max).multiplyScalar(.001)) > .001) return;
  }

  // Copy only the vertices used by each pad. This deinterleaves the authored
  // attributes once without writing to any geometry shared by another BRZ.
  const geometries = parts.map(({ ids, indices }) => {
    const geometry = new BufferGeometry().setIndex(indices);
    for (const [name, attr] of Object.entries(source.attributes)) {
      const values = new Float32Array(ids.length * attr.itemSize);
      let offset = 0;
      for (const id of ids) for (let j = 0; j < attr.itemSize; j++) values[offset++] = attr.getComponent(id, j);
      geometry.setAttribute(name, new Float32BufferAttribute(values, attr.itemSize));
    }
    return geometry;
  });
  const metal = new Color(0xd0d5da), rubber = new Color(0x22262a);
  const normal = new Vector3(0, .362, -.932);
  const plate = (i: 0 | 1 | 2, name: string) => {
    const [x, y, z] = pads[i].contact;
    const geometry = geometries[i].applyMatrix4(mesh.matrix).translate(-x, -y, -z);
    // The grip dots are distinct islands raised just above the backing.
    // The accelerator's contact hits metal, while the others land on rubber.
    // Tint the native vertices so each complete face still takes one draw.
    const vertices = geometry.getAttribute("position");
    const colors = new Float32BufferAttribute(new Float32Array(vertices.count * 3), 3);
    const split = i === 0 ? .0007 : -.00065;
    for (let j = 0; j < vertices.count; j++) {
      const color = v.fromBufferAttribute(vertices, j).dot(normal) > split ? rubber : metal;
      colors.setXYZ(j, color.r, color.g, color.b);
    }
    // The exported grip quads have independent corners. Keep the backing
    // fully opaque and map each pair of grip triangles onto a 13 mm circle.
    const uv = new Float32BufferAttribute(new Float32Array(vertices.count * 2).fill(.5), 2);
    const index = geometry.index!;
    const bounds = new Box3(), center = new Vector3();
    for (let j = 0; j + 5 < index.count && colors.getX(index.getX(j)) < .03; j += 6) {
      bounds.makeEmpty();
      for (let k = j; k < j + 6; k++) bounds.expandByPoint(v.fromBufferAttribute(vertices, index.getX(k)));
      bounds.getCenter(center);
      for (let k = j; k < j + 6; k++) {
        const id = index.getX(k);
        v.fromBufferAttribute(vertices, id).sub(center);
        uv.setXY(id, .5 + v.x / .0175, .5 + (v.y * .932 + v.z * .362) / .0175);
      }
    }
    geometry.setAttribute("uv", uv);
    geometry.setAttribute("color", colors);
    const face = new Mesh(geometry, mesh.material);
    face.name = "brz-pedal-" + name;
    face.receiveShadow = mesh.receiveShadow;
    face.castShadow = mesh.castShadow;
    face.layers.mask = mesh.layers.mask;
    return face;
  };
  const throttle = plate(0, "throttle"), brake = plate(1, "brake"), clutch = plate(2, "clutch");
  mesh.geometry = geometries[3];
  let disposed = false;
  return {
    throttle, brake, clutch,
    setActive(active: boolean) {
      if (disposed) return;
      if (active && mesh.geometry === source) mesh.geometry = geometries[3];
      if (!active && mesh.geometry === geometries[3]) mesh.geometry = source;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (mesh.geometry === geometries[3]) mesh.geometry = source;
      for (const pad of [throttle, brake, clutch]) pad.removeFromParent();
      for (const geometry of geometries) geometry.dispose();
    },
  };
}
