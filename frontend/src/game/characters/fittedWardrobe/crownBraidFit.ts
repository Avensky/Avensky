import { BufferGeometry, MathUtils, SkinnedMesh, Vector3, type Object3D } from "three";
import { clothingPieceFor, type ClothingPiece } from "../clothingPieces";
import { torsoDepth, type TorsoSurface } from "./miaFit";

const chestPieces = new Set<ClothingPiece>(["shirt", "corset", "coat", "dress", "bra", "collar", "armor", "harness"]);
const step = .005;
const columnWidth = .006;
const rootHeight = 1.515;
const clearance = .006;

/** Clear Sophie's front lengths over the worn bodice without reshaping her crown. */
export function fitCrownBraids(hair: Object3D, actor: Object3D, body: SkinnedMesh) {
  if (hair.name !== "Sophie_01") return () => {};
  const meshes: SkinnedMesh[] = [];
  hair.traverse(part => {
    if (!(part instanceof SkinnedMesh)) return;
    const position = part.geometry.getAttribute("position"), groom = part.geometry.getAttribute("_avensky_groom");
    if (position?.itemSize === 3 && groom?.itemSize === 3 && groom.count === position.count) meshes.push(part);
  });
  if (!meshes.length) return () => {};
  const front = (section: number, y: number, z: number) => (section === 4 || section === 6) && y < rootHeight && z > .005;
  let bottom = rootHeight;
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute("position"), groom = mesh.geometry.getAttribute("_avensky_groom");
    for (let i = 0; i < position.count; i++) {
      if (front(Math.round(groom.getZ(i)), position.getY(i), position.getZ(i))) bottom = Math.min(bottom, position.getY(i));
    }
  }
  if (bottom === rootHeight) return () => {};
  const surfaces: TorsoSurface[] = [];
  actor.traverseVisible(part => {
    if (!(part instanceof SkinnedMesh) || part === body) return;
    const piece = clothingPieceFor(part);
    if (piece && chestPieces.has(piece)) surfaces.push({ mesh: part, rear: false });
  });
  const depth = torsoDepth(body, surfaces, [bottom - .015, rootHeight]);
  const first = Math.floor(bottom / step), last = Math.ceil(rootHeight / step);
  const profiles = new Map<number, Float64Array>();
  const profileKey = (section: number, column: number) => section * 1024 + column;
  // Nearby fibers share an offset so their interleaved depth stays intact.
  // Keep the braid and loose-wave sections separate, and sample their actual
  // horizontal footprint so an already-clear wave does not move with its neighbor.
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute("position"), groom = mesh.geometry.getAttribute("_avensky_groom");
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      if (!front(Math.round(groom.getZ(i)), y, z)) continue;
      const surface = depth.sample(x, y, false);
      if (surface === undefined) continue;
      const offset = Math.max(0, surface + clearance - z);
      const row = MathUtils.clamp(Math.floor(y / step) - first, 0, last - first);
      if (!offset) continue;
      const column = Math.floor(x / columnWidth);
      for (let side = 0; side < 2; side++) {
        const key = profileKey(Math.round(groom.getZ(i)), column + side);
        let profile = profiles.get(key);
        if (!profile) { profile = new Float64Array(last - first + 1); profiles.set(key, profile); }
        profile[row] = Math.max(profile[row], offset);
        if (row + 1 < profile.length) profile[row + 1] = Math.max(profile[row + 1], offset);
      }
    }
  }
  for (const profile of profiles.values()) {
    // Bridge the bodice lip gradually; a visible ruffle must not create a
    // horizontal step in the hair. Roots and all rear lengths stay authored.
    const fall = step * .8;
    for (let i = 1; i < profile.length; i++) profile[i] = Math.max(profile[i], profile[i - 1] - fall);
    for (let i = profile.length - 2; i >= 0; i--) profile[i] = Math.max(profile[i], profile[i + 1] - fall);
  }
  function offsetAt(section: number, x: number, y: number) {
    const row = MathUtils.clamp(y / step - first, 0, last - first), low = Math.floor(row);
    const column = x / columnWidth, left = Math.floor(column);
    const at = (index: number) => {
      const profile = profiles.get(profileKey(section, index));
      return profile ? MathUtils.lerp(profile[low], profile[Math.min(low + 1, profile.length - 1)], row - low) : 0;
    };
    return MathUtils.lerp(at(left), at(left + 1), column - left) * (1 - MathUtils.smoothstep(y, 1.475, rootHeight));
  }
  const owned: { mesh: SkinnedMesh; source: BufferGeometry; geometry: BufferGeometry }[] = [];
  const normal = new Vector3(), influences = new Map<string, number>();
  for (const mesh of meshes) {
    const source = mesh.geometry, position = source.getAttribute("position"), groom = source.getAttribute("_avensky_groom");
    const bones = new Map(mesh.skeleton.bones.map((bone, index) => [bone.name, index]));
    let geometry: BufferGeometry | undefined;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      if (!front(Math.round(groom.getZ(i)), y, z)) continue;
      const section = Math.round(groom.getZ(i));
      const facing = MathUtils.smoothstep(z, .005, .04), offset = offsetAt(section, x, y) * facing;
      if (offset < 1e-7) continue;
      geometry ??= source.clone();
      geometry.getAttribute("position").setXYZ(i, x, y, z + offset);
      const normals = geometry.getAttribute("normal");
      if (normals) {
        const dx = (offsetAt(section, x + .001, y) - offsetAt(section, x - .001, y)) / .002 * facing;
        const dy = (offsetAt(section, x, y + .001) - offsetAt(section, x, y - .001)) / .002 * facing;
        const t = MathUtils.clamp((z - .005) / .035, 0, 1);
        const dz = 1 + offsetAt(section, x, y) * 6 * t * (1 - t) / .035;
        normal.fromBufferAttribute(normals, i);
        normal.z /= dz;
        normal.x -= dx * normal.z;
        normal.y -= dy * normal.z;
        normal.normalize();
        normals.setXYZ(i, normal.x, normal.y, normal.z);
      }
      // The corrected chest span follows the supporting garment through
      // torso motion. The head still owns the crown and the free upper span.
      const contact = (1 - MathUtils.smoothstep(y, 1.39, 1.47)) * facing;
      const joints = geometry.getAttribute("skinIndex"), weights = geometry.getAttribute("skinWeight");
      if (!contact || !joints || !weights) continue;
      influences.clear();
      depth.sample(x, y, false, influences);
      if (!influences.size) continue;
      for (const [name, weight] of influences) influences.set(name, weight * contact);
      for (let slot = 0; slot < 4; slot++) {
        const name = mesh.skeleton.bones[joints.getComponent(i, slot)]?.name;
        const weight = weights.getComponent(i, slot) * (1 - contact);
        if (name && weight) influences.set(name, (influences.get(name) ?? 0) + weight);
      }
      const ranked = [...influences].filter(([name, weight]) => bones.has(name) && weight > 0)
        .sort((a, b) => b[1] - a[1]).slice(0, 4);
      const total = ranked.reduce((sum, [, weight]) => sum + weight, 0);
      if (!total) continue;
      for (let slot = 0; slot < 4; slot++) {
        joints.setComponent(i, slot, ranked[slot] ? bones.get(ranked[slot][0])! : 0);
        weights.setComponent(i, slot, (ranked[slot]?.[1] ?? 0) / total);
      }
    }
    if (geometry) {
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      mesh.geometry = geometry;
      owned.push({ mesh, source, geometry });
    }
  }
  depth.dispose();
  return () => {
    for (const { mesh, source, geometry } of owned.splice(0)) {
      if (mesh.geometry === geometry) mesh.geometry = source;
      geometry.dispose();
    }
  };
}
