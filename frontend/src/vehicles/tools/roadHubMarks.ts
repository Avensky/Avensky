import { Color, Mesh, MeshStandardMaterial, Triangle, Vector3, type BufferGeometry, type Object3D } from "three";
import { FLEET_SURFACES } from "./fleetMaterialLibrary.ts";

const suffix = "|a91-cap-disc-v2";
const finish = FLEET_SURFACES["rim-painted"];
const color = new Color(finish.color).toArray().join(", ");

// The painted disc uses the first 14 triangles. The small UV island at
// (.885, .734) belongs to the surrounding bezel, which stays polished.
function isolatedCap(g: BufferGeometry) {
  const p = g.getAttribute("position"), uv = g.getAttribute("uv"), index = g.index;
  if (!index || g.groups.length || !p || p.itemSize !== 3 || uv?.count !== p.count || uv.itemSize !== 2) return false;
  const count = p.count === 5336 ? 18 : p.count === 5334 || p.count === 5414 ? 16 : 0;
  if (!count || index.count !== (p.count === 5414 ? 26790 : 26580)) return false;
  // Only the left front has a split seam. On the other rims vertices
  // 16 and 17 are behind the cap, on the mounting plate.
  for (let i = 0; i < 18; i++) {
    if (i >= count) {
      if (!(p.getX(i) < .08)) return false;
    } else {
      const radius = Math.hypot(p.getY(i), p.getZ(i));
      if (!(Math.abs(p.getX(i) - .096808) < .00001 && radius > .0188 && radius < .0237)) return false;
    }
  }
  for (let i = 0; i < index.count; i++) {
    if ((index.getX(i) < count) !== (i < 42)) return false;
  }
  // The measured center ray hits triangle 7. Verify both the physical
  // center and its printed texel rather than relying on disc size alone.
  const a = index.getX(21), b = index.getX(22), c = index.getX(23);
  const face = new Triangle().setFromAttributeAndIndices(p, a, b, c);
  const weights = face.getBarycoord(new Vector3(.096808, 0, 0), new Vector3());
  if (!weights || Math.min(weights.x, weights.y, weights.z) < 0) return false;
  const u = weights.x * uv.getX(a) + weights.y * uv.getX(b) + weights.z * uv.getX(c);
  const v = weights.x * uv.getY(a) + weights.y * uv.getY(b) + weights.z * uv.getY(c);
  return Math.abs(u - .499155) < .0001 && Math.abs(v - .385002) < .0001;
}

function plainCap(source: MeshStandardMaterial) {
  const copy = source.clone(), key = source.customProgramCacheKey();
  copy.customProgramCacheKey = () => key + suffix;
  copy.onBeforeCompile = function (shader, renderer) {
    source.onBeforeCompile.call(this, shader, renderer);
    shader.vertexShader = "varying float a91Disc;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      a91Disc = (gl_VertexID < 18 && position.x > .0967) ? 1. : 0.;
    `);
    shader.fragmentShader = "varying float a91Disc;\n" + shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      if (a91Disc > .5) {
        diffuseColor = vec4(${color}, opacity);
        normal = nonPerturbedNormal;
        roughnessFactor = ${finish.roughness};
        metalnessFactor = ${finish.metalness};
      }
    `);
  };
  return copy;
}

export function cleanRoadHubMarks(id: string, root: Object3D) {
  if (id !== "review-gr-supra-a91-cf") return;
  const originals = new Map<Mesh, MeshStandardMaterial>();
  const copies = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
    const source = mesh.material, map = source.map;
    if (source.name !== "rims:_TNRRims_142A18WaTNR_Rim142A_Material1" ||
        !map || map.channel !== 0 || map.offset.lengthSq() || map.repeat.x !== 1 || map.repeat.y !== 1 ||
        map.rotation || !map.matrixAutoUpdate || source.emissiveMap || source.alphaMap || source.alphaTest ||
        source.customProgramCacheKey().endsWith(suffix) || !isolatedCap(mesh.geometry)) return;
    const copy = copies.get(source) ?? plainCap(source);
    copies.set(source, copy);
    originals.set(mesh, source);
    mesh.material = copy;
  });
  if (!originals.size) return;
  return () => {
    for (const [mesh, source] of originals) if (mesh.material === copies.get(source)) mesh.material = source;
    for (const copy of copies.values()) copy.dispose();
    originals.clear();
    copies.clear();
  };
}
