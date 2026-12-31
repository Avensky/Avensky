import { DoubleSide, Mesh, MeshStandardMaterial, type BufferGeometry } from "three";
import { clearLamp } from "./fleetFinish.ts";

// Each draw contains tail lamps, both front assemblies, then more tail
// geometry. Check the indexed islands before treating the front separately.
const covers = { name: "Light_glass", vertices: 1923, indices: 6858, first: 684, end: 6294, lo: 149, hi: 1721 };
const buckets = { name: "Light", vertices: 6304, indices: 17268, first: 3882, end: 17124, lo: 1463, hi: 6250 };

function matchesFront(g: BufferGeometry, part: typeof covers) {
  const p = g.getAttribute("position"), index = g.index;
  if (!index || g.groups.length || p?.count !== part.vertices || index.count !== part.indices) return false;
  for (let i = 0; i < index.count; i++) {
    const v = index.getX(i), front = i >= part.first && i < part.end;
    if (v >= p.count || front !== (v >= part.lo && v < part.hi)) return false;
    if (front && !(p.getY(v) > 1.53 && p.getY(v) < 2.15)) return false;
  }
  return true;
}

export function torreyOptics(mesh: Mesh) {
  const source = mesh.material, g = mesh.geometry;
  if (!(source instanceof MeshStandardMaterial)) return;
  const part = source.name === covers.name ? covers : source.name === buckets.name ? buckets : undefined;
  if (!part || !g.index || !matchesFront(g, part)) return;
  const front = part === covers ? new MeshStandardMaterial({ name: "Torrey headlight cover" }) : source.clone();
  if (part === covers) {
    clearLamp(front);
    // The cover and inner lens overlap along the driver’s sight line.
    front.opacity = .055;
    front.roughness = .065;
    front.userData.opticalCover = true;
  } else {
    // The housing atlas is fully opaque. Its black backing otherwise
    // draws on top of the reflector. Keep the normal and accent maps.
    front.transparent = false;
    front.depthTest = front.depthWrite = true;
    front.side = DoubleSide;
    front.opacity = 1;
    front.alphaTest = 0;
    front.emissiveIntensity = Math.min(front.emissiveIntensity, .35);
  }
  const geometry = g.clone();
  const order = Array.from(g.index.array as ArrayLike<number>);
  const frontIndices = order.splice(part.first, part.end - part.first);
  geometry.setIndex(order.concat(frontIndices));
  geometry.addGroup(0, order.length, 0);
  geometry.addGroup(order.length, frontIndices.length, 1);
  mesh.geometry = geometry;
  mesh.material = [source, front];
  return () => {
    if (mesh.geometry === geometry) mesh.geometry = g;
    geometry.dispose();
    front.dispose();
  };
}

// Only the two inner projector lenses receive the fitted beam. Leave the
// outer glass, running strips, markers and rear chambers out of the overlay.
export function torreyProjectors(g: BufferGeometry) {
  if (!g.index || !matchesFront(g, covers)) return;
  const selected: number[] = [];
  for (let i = covers.first; i < covers.end; i++) {
    const v = g.index.getX(i);
    const left = i >= 228 * 3 && i < 268 * 3 || i >= 586 * 3 && i < 694 * 3;
    const right = i >= 712 * 3 && i < 752 * 3 || i >= 1070 * 3 && i < 1178 * 3;
    if (left !== (v >= 149 && v < 205 || v >= 545 && v < 614) ||
        right !== (v >= 623 && v < 679 || v >= 1019 && v < 1088)) return;
    if (left || right) selected.push(v);
  }
  return selected;
}
