import { Color, DoubleSide, MeshStandardMaterial, type BufferGeometry, type Mesh } from "three";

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

// The standard export omits normals. Preserve GLTFLoader's derivative
// shading for these meshes or the garage's HDR pass can receive NaNs.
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
    const face = new MeshStandardMaterial({
      name: "Model 3 mirror face", flatShading, color: new Color(.72, .78, .84),
      metalness: .93, roughness: .06, side: DoubleSide,
    });
    face.userData.mirrorFace = true;
    mesh.material = face;
    return () => { face.dispose(); };
  }
  if (!source.userData.cabinWindow || source.name !== (base ? "AL_MATERIAL_00027" : "glass.1")) return;
  if (base && mesh.name === "AL_UNCLASSIFIED_00102" && vertices === 950 && indices === 5688) {
    const roof = roofFinish(flatShading);
    mesh.material = roof;
    return () => { roof.dispose(); };
  }
  if (mesh.name !== (base ? "AL_UNCLASSIFIED_00101" : "Object_239")) return;
  const split = partition(geometry, base);
  if (!split) return;
  const roof = roofFinish(flatShading);
  mesh.geometry = split;
  mesh.material = [roof, source];
  return () => {
    if (mesh.geometry === split) mesh.geometry = geometry;
    split.dispose();
    roof.dispose();
  };
}
