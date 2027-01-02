// Private, build-time BRZ derivative. All numbers below are specific to the
// measured source. A new export needs a fresh alignment and surface audit.
import { createHash } from 'node:crypto';

const measuredSource = '3f6b5f2ebd6c5bbf7f1badfcc6d4d04e4b97d229dcbfe578516a1df0ece06f9d';

// Rigid least-squares fits of the 23,410 FR rim vertices to each corner in
// its *local* frame. Preserve the original pivots, baked camber and toe.
// Use rotations only so winding, tire normals and tangent handedness survive.
const fits = {
  FR: {},
  FL: {
    rotation: [0.0000012647, 0.9999619178, -0.0087271386, 0.0000003284],
    translation: [0.0000065656, 0.0000281697, -0.0000846788],
  },
  RL: {
    rotation: [-0.0008715225, 0.9999615398, -0.0087269289, 0.0000002715],
    translation: [0.000127468, 0.000022183, -0.0000725614],
  },
  RR: {
    rotation: [0.0000009839, -0.0000055754, -0.0008721749, 0.9999996196],
    translation: [-0.0001904955, -0.0000100287, -0.0000037224],
  },
};

export function packBrzWheels(input) {
  if (createHash('sha256').update(input).digest('hex') !== measuredSource) {
    throw Error('Wheel fit requires the measured BRZ source');
  }
  const raw = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  const end = 20 + raw.readUInt32LE(12);
  const doc = JSON.parse(raw.subarray(20, end));
  const wheel = id => doc.nodes.find(n => n.name === 'WHEEL_' + id);
  // The FR tire has the finer sidewall subdivision. The rear rotors have a
  // different offset, so leave all brake geometry on its original corner.
  const primitives = doc.meshes[wheel('FR').mesh].primitives.filter(p => [45, 48, 49, 51].includes(p.material));
  const shared = doc.meshes.push({ name: 'WheelDetail', primitives }) - 1;
  for (const [id, pose] of Object.entries(fits)) {
    const node = wheel(id);
    const brakes = doc.meshes[node.mesh];
    brakes.primitives = brakes.primitives.filter(p => p.material === 46 || p.material === 47);
    node.children = [
      doc.nodes.push({ name: node.name + '_Brakes', mesh: node.mesh }) - 1,
      doc.nodes.push({ name: node.name + '_Detail', mesh: shared, ...pose }) - 1,
    ];
    delete node.mesh;
  }
  // Removed center badges were the sole consumers of material 50, the last
  // texture and its two embedded image variants in this pinned GLB.
  doc.materials.splice(50, 1);
  doc.textures.pop();
  doc.images.splice(-2);
  // Every primitive in this export is Draco-compressed. Copy only live views
  // verbatim, including their alignment, without a second lossy compression.
  const liveViews = new Set(doc.images.map(i => i.bufferView));
  const accessors = [];
  const accessor = i => accessors.push(doc.accessors[i]) - 1;
  for (const mesh of doc.meshes) for (const p of mesh.primitives) {
    if (p.material > 50) p.material--;
    liveViews.add(p.extensions.KHR_draco_mesh_compression.bufferView);
    p.indices = accessor(p.indices);
    for (const key in p.attributes) p.attributes[key] = accessor(p.attributes[key]);
  }
  doc.accessors = accessors;
  const chunks = [], remap = new Map();
  let length = 0;
  doc.bufferViews = doc.bufferViews.filter((view, i) => {
    if (!liveViews.has(i)) return false;
    remap.set(i, remap.size);
    const offset = end + 8 + (view.byteOffset ?? 0);
    const size = (view.byteLength + 3) & ~3;
    chunks.push(raw.subarray(offset, offset + size));
    view.byteOffset = length;
    length += size;
    return true;
  });
  for (const image of doc.images) image.bufferView = remap.get(image.bufferView);
  for (const mesh of doc.meshes) for (const p of mesh.primitives) {
    const draco = p.extensions.KHR_draco_mesh_compression;
    draco.bufferView = remap.get(draco.bufferView);
  }
  doc.buffers[0].byteLength = length;
  const json = Buffer.from(JSON.stringify(doc));
  const padded = (json.length + 3) & ~3;
  const header = Buffer.alloc(28 + padded, 0x20);
  [0x46546c67, 2, header.length + length, padded, 0x4e4f534a].forEach((n, i) => header.writeUInt32LE(n, i * 4));
  json.copy(header, 20);
  header.writeUInt32LE(length, 20 + padded);
  header.writeUInt32LE(0x004e4942, 24 + padded);
  return Buffer.concat([header, ...chunks]);
}
