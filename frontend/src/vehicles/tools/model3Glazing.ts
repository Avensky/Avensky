import { DoubleSide, FrontSide, MeshStandardMaterial, type BufferGeometry, type Mesh } from "three";
import { indexFingerprint } from "../damage/roadPartSlices.ts";
import { mirrorGlass } from "./fleetReflections.ts";

const standard = "review-model-3-standard-source";
const realistic = "review-model-3-realistic-graphics";

// Only the three silver faces. Housings, stalks, cabin trim and lamp covers
// must retain their original finishes. Use the active scene's environment.
function mirrorFace(mesh: Mesh, base: boolean, vertices: number, indices: number) {
  if (vertices === 119 && indices === 624)
    return mesh.name === (base ? "AL_UNCLASSIFIED_00098" : "Object_234");
  if (vertices !== 224 || indices !== 1200) return false;
  return base ? mesh.name === "AL_UNCLASSIFIED_00129" || mesh.name === "AL_UNCLASSIFIED_00151" :
    mesh.name === "Object_305" || mesh.name === "Object_365";
}

// Each released pane has separately wound inner and outer walls, about
// 2 mm apart. Match their topology before enabling back-face culling.
// The packed road files narrow the index type but preserve its values.
const shells = new Map<string, [vertices: number, fingerprint: number]>([
  ["AL_UNCLASSIFIED_00011", [950, 4203858123]], ["Object_403", [950, 4203858123]],
  ["AL_UNCLASSIFIED_00128", [458, 4056768570]], ["Object_303", [458, 4056768570]],
  ["AL_UNCLASSIFIED_00150", [458, 888475613]], ["Object_363", [458, 888475613]],
  ["AL_UNCLASSIFIED_00139", [864, 469812097]], ["Object_334", [864, 469812097]],
  ["AL_UNCLASSIFIED_00159", [864, 3264988544]], ["Object_392", [864, 3264988544]],
  ["AL_UNCLASSIFIED_00099", [512, 3696907824]], ["AL_UNCLASSIFIED_00100", [512, 697455059]],
  ["Object_237", [1024, 1453826999]],
  ["AL_UNCLASSIFIED_00101", [1298, 2821531875]], ["AL_UNCLASSIFIED_00102", [950, 2277432481]],
  ["Object_239", [2248, 1422033629]],
]);

// The standard export omits normals. The upgraded version averages the
// narrow perimeter walls into the panes, drawing jagged highlights. Use
// area-weighted normals so the broad faces control the reflections.
function smoothPane(copy: BufferGeometry) {
  copy.computeVertexNormals();
  const n = copy.getAttribute("normal");
  for (let i = 0; i < n.count; i++) {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i);
    if (!(x * x + y * y + z * z > .99)) return false;
  }
  return true;
}

function roofFinish(flatShading: boolean) {
  const material = new MeshStandardMaterial({
    name: "Model 3 panoramic roof", flatShading, color: "#19232e", metalness: .32, roughness: .17, side: DoubleSide,
  });
  material.userData.opaqueRoof = true;
  return material;
}

// Both rear panes extend over the back seats. In local coordinates the gap
// between two transverse vertex rows is (-126.35, -116.15) in one export
// and (-1.9925, -1.8905) in the other. Keep whole strips through the last
// roof row. The second export includes the front roof in the same draw.
function partition(source: BufferGeometry, base: boolean) {
  const pos = source.getAttribute("position"), index = source.index;
  if (!index || source.groups.length || pos.count !== (base ? 1298 : 2248) ||
      index.count !== (base ? 7776 : 13464)) return;
  const roof: number[] = [], glass: number[] = [];
  const cut = base ? -121 : -1.94;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    const forward = Math.max(pos.getY(a), pos.getY(b), pos.getY(c));
    (forward > cut ? roof : glass).push(a, b, c);
  }
  if (glass.length !== 1368 * 3 || roof.length !== (base ? 1224 : 3120) * 3) return;
  const copy = source.clone();
  copy.setIndex(roof.concat(glass));
  copy.addGroup(0, roof.length, 0);
  copy.addGroup(roof.length, glass.length, 1);
  return copy;
}

// Run after the ordinary tint pass so the rear window keeps its owner tint.
// Only the mixed pane needs new groups. Never edit the cached GLB geometry.
export function fitModel3Glazing(id: string, mesh: Mesh) {
  const base = id === standard;
  if (!base && id !== realistic) return;
  const source = mesh.material, geometry = mesh.geometry;
  if (!(source instanceof MeshStandardMaterial) || !geometry.index) return;
  const flatShading = !geometry.hasAttribute("normal");
  const vertices = geometry.getAttribute("position")?.count, indices = geometry.index.count;
  if (source.name === "mirror_inside.0" && mirrorFace(mesh, base, vertices, indices)) {
    const face = mirrorGlass("Model 3 mirror face", flatShading);
    mesh.material = face;
    return () => { face.dispose(); };
  }
  if (!source.userData.cabinWindow || geometry.groups.length) return;
  const profile = shells.get(mesh.name);
  if (!profile || profile[0] !== vertices || base !== mesh.name.startsWith("AL_")) return;
  const frontRoof = base && mesh.name === "AL_UNCLASSIFIED_00102";
  const mixed = mesh.name === (base ? "AL_UNCLASSIFIED_00101" : "Object_239");
  const slot = frontRoof || mixed ? (base ? "AL_MATERIAL_00027" : "glass.1") :
    (base ? "AL_MATERIAL_00005" : "glass.0");
  if (source.name !== slot || (frontRoof && indices !== 5688)) return;
  const paired = indexFingerprint(geometry) === profile[1];
  // Preserve the existing roof partition on other matching exports without
  // assuming their glass is closed.
  if (!paired && !frontRoof && !mixed) return;

  const copy = mixed ? partition(geometry, base) : geometry.clone();
  if (!copy) return;
  if (paired && !smoothPane(copy)) {
    copy.dispose();
    return;
  }
  const roof = frontRoof || mixed ? roofFinish(!copy.hasAttribute("normal")) : undefined;
  const window = paired && !frontRoof ? source.clone() : undefined;
  if (window) {
    // From either seat or street the nearer surface carries the tint once.
    window.side = FrontSide;
    window.flatShading = false;
  }
  mesh.geometry = copy;
  const glass = window ?? source;
  mesh.material = roof && mixed ? [roof, glass] : roof ?? glass;
  return () => {
    if (mesh.geometry === copy) mesh.geometry = geometry;
    copy.dispose();
    roof?.dispose();
    window?.dispose();
  };
}
