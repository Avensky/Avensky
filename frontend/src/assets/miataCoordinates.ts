import { Mesh, MeshStandardMaterial, Texture, type BufferGeometry, type Object3D } from "three";
import type { GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import { ASSET_ROUTE } from "./assetPaths.ts";

type Layout = Pick<GLTFParser, "json"> & { options: Pick<GLTFParser["options"], "path"> };
const secondary = /^(?:uv[1-9]|texcoord_[1-9])$/i;

// These attributes include distinct coordinates. Keep them in the GLB and
// omit them only from an unmodified parse whose maps all use the first set.
export function miataCoordinates(root: Object3D) {
  const geometries = new Set<BufferGeometry>();
  let extra = 0, bytes = 0, primary = 0, safe = true;
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return;
    const m = mesh.material, g: BufferGeometry = mesh.geometry;
    if (!(m instanceof MeshStandardMaterial) || Object.values(m).some(t => t instanceof Texture && t.channel !== 0) ||
        mesh.morphTargetInfluences?.length || "isSkinnedMesh" in mesh) safe = false;
    if (geometries.has(g)) return;
    geometries.add(g);
    const uv = g.getAttribute("uv");
    if (uv && uv.itemSize === 2 && uv.count === g.getAttribute("position")?.count) primary++;
    for (const [key, attr] of Object.entries(g.attributes)) {
      if (!secondary.test(key)) continue;
      if (attr.itemSize !== 2 || attr.count !== uv?.count || !(attr.array instanceof Float32Array) ||
          attr.normalized || "isInterleavedBufferAttribute" in attr) safe = false;
      extra++;
      bytes += attr.count * attr.itemSize * attr.array.BYTES_PER_ELEMENT;
    }
  });
  return { geometries, primary, extra, bytes, safe };
}

export function omitUnusedMiataCoordinates(parser: Layout, root: Object3D, release?: string) {
  if (!release) return;
  const path = ASSET_ROUTE + "/" + release + "/models/";
  const packed = parser.options.path === path + "staging-driving/";
  if (!packed && parser.options.path !== path + "staging-evaluation/vehicles/normalized/") return;
  const doc = parser.json, view = doc.bufferViews?.[1];
  if (doc.meshes?.length !== 147 || doc.nodes?.length !== 202 || doc.materials?.length !== 50 ||
      doc.materials[12]?.name !== "RLA_miata_halo_L" || doc.materials[21]?.name !== "RLA_miata_brakelight" ||
      doc.materials[22]?.name !== "RLA_miata_glass" || doc.materials[32]?.name !== "RLA_miata_highbeam_halo" ||
      doc.accessors?.length !== 1076 || doc.images?.length !== 12 || doc.images[0]?.bufferView !== 16 ||
      doc.textures?.length !== 12 || doc.bufferViews?.length !== 28 || view?.byteStride !== 8 ||
      view.byteLength !== (packed ? 7956840 : 18014480) || doc.animations?.length || doc.skins?.length) return;
  const { geometries, primary, extra, bytes, safe } = miataCoordinates(root);
  if (!safe || primary !== 147 || geometries.size !== 147 || extra !== 374 || bytes !== 15021552) return;
  for (const g of geometries) for (const key of Object.keys(g.attributes))
    if (secondary.test(key)) g.deleteAttribute(key);
}

