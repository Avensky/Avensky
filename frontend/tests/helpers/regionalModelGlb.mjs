import { createHash } from "node:crypto";

/** Public synthetic triangles exercise the production parser and draw paths.
 * These bytes never impersonate or replace a cataloged commercial export. */
export function syntheticRegionalGlb(change = () => {}) {
  const vertices = new Float32Array([0, 0, 0, 2, 0, 0, 0, 0, 2]);
  const binary = Buffer.from(vertices.buffer);
  const doc = {
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [0, 1].map(material => ({ attributes: { POSITION: 0 }, material })) }],
    buffers: [{ byteLength: binary.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: binary.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [2, 0, 2] }],
    materials: ["asphalt_01", "MarkingRoad"].map(name => ({ name, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 1 } })),
  };
  change(doc);
  const raw = Buffer.from(JSON.stringify(doc)), json = Buffer.alloc(Math.ceil(raw.length / 4) * 4, 32);
  raw.copy(json);
  const bytes = Buffer.alloc(12 + 8 + json.length + 8 + binary.length);
  bytes.writeUInt32LE(0x46546c67, 0); bytes.writeUInt32LE(2, 4); bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(json.length, 12); bytes.writeUInt32LE(0x4e4f534a, 16); json.copy(bytes, 20);
  const offset = 20 + json.length;
  bytes.writeUInt32LE(binary.length, offset); bytes.writeUInt32LE(0x004e4942, offset + 4); binary.copy(bytes, offset + 8);
  return new Uint8Array(bytes);
}

export function syntheticDependency(dependency, bytes) {
  return { ...dependency, size: bytes.byteLength, sha256: createHash("sha256").update(bytes).digest("hex") };
}
