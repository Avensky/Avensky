import { Mesh, MeshStandardMaterial, type BufferGeometry, type Object3D } from "three";

const pickups = new Set([
  "review-tacoma-single-cab", "review-tacoma-baja-sprint", "review-strand-rescue-08",
  "review-tacoma-trd-pro-2024", "review-tacoma-baja",
]);

function matches(node: Object3D, name: string, vertices: number, indices: number): node is Mesh {
  if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial) ||
      node.material.name !== name || node.material.emissiveMap || !node.visible || !node.material.visible) return false;
  const g = node.geometry, p = g.getAttribute("position");
  return !g.groups.length && p?.itemSize === 3 && p.count === vertices && g.index?.count === indices &&
    g.drawRange.start === 0 && g.drawRange.count >= indices;
}

// The packed TRD Pro narrows indices to 16 bits. The original position
// coordinates and ordering survive that conversion, including on No. 27.
function point(mesh: Mesh, i: number, x: number, y: number, z: number) {
  const p = mesh.geometry.getAttribute("position");
  return p.getX(i) === x && p.getY(i) === y && p.getZ(i) === z;
}

export function isPickupCenter(mesh: Mesh) {
  if (!matches(mesh, "Red Detail", 414, 1104) || !mesh.parent ||
      !point(mesh, 0, 3303, 2218, 8033) || !point(mesh, 413, 3208, 2229, 8066)) return false;
  const wheel = /^(?:Stowed_[LR]_)?Wheel_(Front|Rear)_(Left|Right)$/;
  // The TRD Pro moves each measured wheel part into an anonymous spin group.
  const rolling = !mesh.matrixAutoUpdate && !mesh.parent.name;
  if (!rolling && !wheel.test(mesh.parent.name) && !wheel.test(mesh.parent.parent?.name ?? "")) return false;
  if (!mesh.parent.children.some(n => matches(n, "Coat_Black_R0.1_", 2363, 7278))) return false;
  // The raised lettering uses vertices 0..329. Keep every triangle of the
  // outer red ring, including the lip around the recessed black cap.
  const index = mesh.geometry.index!;
  for (let i = 0; i < index.count; i++) {
    const v = index.getX(i);
    if (i < 852 ? v >= 330 : v < 330 || v >= 414) return false;
  }
  return true;
}

export function cleanPickupGrille(id: string, root: Object3D) {
  if (!pickups.has(id)) return;
  let chrome: Mesh | undefined, relief: Mesh | undefined, panel: Mesh | undefined;
  const rings = new Map<BufferGeometry, { copy: BufferGeometry; meshes: Mesh[] }>();
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const part = node.parent?.name;
    if (part === "radiator_01" && matches(node, "Plastic_Black_R0.6_", 1414, 5412) &&
        point(node, 0, 2832, 2000, 8008) && point(node, 1413, 3426, 1873, 8027)) relief = node;
    if (part === "radiator_02" && matches(node, "Metal_Chrome_R0.0_", 5312, 30600) &&
        point(node, 0, 2783, 1971, 8002) && point(node, 5311, 3882, 1836, 8014)) chrome = node;
    if (part === "radiator_09" && matches(node, "Matte_DarkBlack", 258, 870)) panel = node;
    if (!isPickupCenter(node)) return;
    const source = node.geometry;
    let ring = rings.get(source);
    if (!ring) {
      const copy = source.clone();
      copy.setDrawRange(852, 252);
      ring = { copy, meshes: [] };
      rings.set(source, ring);
    }
    ring.meshes.push(node);
    node.geometry = ring.copy;
  });
  // Both the six chrome faces and the raised black outlines spell the
  // make. Require the intact grille behind them before hiding either.
  const hide = chrome && relief && panel && chrome.parent?.parent === panel.parent?.parent &&
    relief.parent?.parent === panel.parent?.parent ? [chrome, relief] : [];
  if (!hide.length && !rings.size) return;
  for (const mesh of hide) mesh.visible = false;
  return () => {
    for (const mesh of hide.splice(0)) mesh.visible = true;
    for (const [source, { copy, meshes }] of rings) {
      for (const mesh of meshes) if (mesh.geometry === copy) mesh.geometry = source;
      copy.dispose();
    }
    rings.clear();
  };
}
