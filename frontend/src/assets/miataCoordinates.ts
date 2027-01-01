import { Mesh, MeshStandardMaterial, RepeatWrapping, Texture, type BufferGeometry, type Object3D } from "three";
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

// Only the shift boot has a second unwrap matching its factory tangent frame.
// Exchange the attributes on this draw before upload. The other leather parts
// share its normal map and material and must keep their own coordinates.
function fitShiftBoot(doc: Layout["json"], root: Object3D) {
  const name = "RLA_miata_shift_boot_M_RLA_miata_interior_leather_0";
  const source = doc.meshes[53], p = source?.primitives?.[0];
  if (source?.name !== name || source.primitives?.length !== 1 || p?.material !== 8 || p.indices !== 302 ||
      p.attributes?.TEXCOORD_0 !== 300 || p.attributes.TEXCOORD_1 !== 301 || p.attributes.TANGENT !== 298 ||
      doc.materials[8]?.normalTexture?.index !== 4 || doc.textures[4]?.source !== 4) return;
  const boot = root.getObjectByName(name);
  if (!(boot instanceof Mesh) || !(boot.material instanceof MeshStandardMaterial)) return;
  const material = boot.material, map = material.normalMap;
  if (material.name !== "RLA_miata_interior_leather" || !map || map.channel !== 0 ||
      map.wrapS !== RepeatWrapping || map.wrapT !== RepeatWrapping ||
      Object.values(material).filter(value => value instanceof Texture).length !== 1) return;
  const g: BufferGeometry = boot.geometry;
  const uv = g.getAttribute("uv"), grain = g.getAttribute("uv1"), tangent = g.getAttribute("tangent");
  if (g.index?.count !== 3840 || uv?.count !== 680 || grain?.count !== 680 ||
      tangent?.count !== 680 || tangent.itemSize !== 4 || tangent.getW(0) !== 1 ||
      tangent.getX(0) !== Math.fround(-.99983156) ||
      !uv.array.every(n => n === 0) || grain.getX(0) !== Math.fround(56.4554) ||
      grain.getY(0) !== Math.fround(132.891) || !grain.array.every(Number.isFinite)) return;
  g.setAttribute("uv", grain);
  g.setAttribute("uv1", uv);
}

export function omitUnusedMiataCoordinates(parser: Layout, root: Object3D, release?: string, stripUnused = true) {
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
  if (!safe || primary !== geometries.size) return;
  const modified = primary === 147 && extra === 374 && bytes === 15021552;
  // The Base keeps the donor buffers and nodes, with ten accessory mesh
  // references detached. Reject partial removals and unrelated re-exports.
  const base = primary === 137 && extra === 371 && bytes === 15020936 &&
    [[11,5], [13,6], [21,13], [25,16], [30,20], [38,26], [39,27], [40,28], [41,29], [42,30]]
      .every(([i, j]) => doc.meshes[j]?.name && doc.nodes[i]?.name === doc.meshes[j].name &&
        doc.nodes[i].mesh === undefined);
  if (!modified && !base) return;
  fitShiftBoot(doc, root);
  if (!stripUnused) return;
  for (const g of geometries) for (const key of Object.keys(g.attributes))
    if (secondary.test(key)) g.deleteAttribute(key);
}

