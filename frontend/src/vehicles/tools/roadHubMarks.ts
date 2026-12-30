import { Color, Mesh, MeshStandardMaterial, type BufferGeometry, type Object3D } from "three";
import { FLEET_SURFACES } from "./fleetMaterialLibrary.ts";

// A91 CF uses one color and normal atlas for the whole rim. The center
// disc is a separate UV island on all four wheels, including the shared rear pair.
const cap = { left: .854, right: .915, top: .704, bottom: .765 };
const finish = FLEET_SURFACES["rim-painted"];
const color = new Color(finish.color).toArray().join(", ");

function isolatedCap(g: BufferGeometry) {
  const p = g.getAttribute("position"), uv = g.getAttribute("uv"), index = g.index;
  if (!index || g.groups.length || !p || p.itemSize !== 3 || uv?.count !== p.count || uv.itemSize !== 2) return false;
  const first = p.count === 5336 ? 845 : p.count === 5334 ? 843 : p.count === 5414 ? 4937 : -1;
  const rear = p.count === 5414, start = rear ? 25017 : 2301;
  if (first === -1 || index.count !== (rear ? 26790 : 26580)) return false;
  for (let i = first; i < first + 76; i++) {
    const u = uv.getX(i), v = uv.getY(i), radius = Math.hypot(p.getY(i), p.getZ(i));
    if (!(p.getX(i) > .0946 && p.getX(i) < .0969 && radius > .0188 && radius < .0262 &&
        u > cap.left && u < cap.right && v > cap.top && v < cap.bottom)) return false;
  }
  // Reject a changed layout even if only the middle of a spoke triangle
  // crosses the box. The two front exports have different vertex numbering.
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (i >= start && i < start + 106 * 3) {
      if (Math.min(a,b,c) < first || Math.max(a,b,c) >= first + 76) return false;
    } else if (Math.min(uv.getX(a),uv.getX(b),uv.getX(c)) < cap.right &&
        Math.max(uv.getX(a),uv.getX(b),uv.getX(c)) > cap.left &&
        Math.min(uv.getY(a),uv.getY(b),uv.getY(c)) < cap.bottom &&
        Math.max(uv.getY(a),uv.getY(b),uv.getY(c)) > cap.top) return false;
  }
  return true;
}

function plainCap(source: MeshStandardMaterial) {
  const copy = source.clone(), key = source.customProgramCacheKey();
  copy.customProgramCacheKey = () => key + "|a91-plain-cap";
  copy.onBeforeCompile = function (shader, renderer) {
    source.onBeforeCompile.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      #ifdef USE_MAP
        if (vMapUv.x > ${cap.left} && vMapUv.x < ${cap.right} &&
            vMapUv.y > ${cap.top} && vMapUv.y < ${cap.bottom}) {
          diffuseColor = vec4(${color}, opacity);
          normal = nonPerturbedNormal;
          roughnessFactor = ${finish.roughness};
          metalnessFactor = ${finish.metalness};
        }
      #endif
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
        source.customProgramCacheKey().endsWith("|a91-plain-cap") || !isolatedCap(mesh.geometry)) return;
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
