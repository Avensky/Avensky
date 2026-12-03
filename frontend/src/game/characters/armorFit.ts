import { BufferGeometry, DoubleSide, MathUtils, Ray, type SkinnedMesh } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { prepareArmorSkin } from "./armorSkin";
import { warpWardrobeGeometry } from "./warpWardrobeGeometry";

const centerZ = .018, columns = 64, bottom = .94, spacing = .015, rows = 35;
const maxInward = .055, maxOutward = .006;
const fitAmount = (y: number) => MathUtils.smoothstep(y, .88, .97) * (1 - MathUtils.smoothstep(y, 1.31, 1.43));
const cubic = (a: number, b: number, c: number, d: number, t: number) =>
  b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

function surface(source: BufferGeometry) {
  const position = source.getAttribute("position"), index = source.getIndex();
  if (!position || !index || !index.count) return;
  // BVH construction reorders triangles. Cached exports and the body retain
  // their own indices, attributes and authored UV seams.
  const geometry = new BufferGeometry().setAttribute("position", position).setIndex(index.clone());
  return { geometry, tree: new MeshBVH(geometry) };
}

/** One low-frequency contour for the shell, its facing, laces and fasteners. */
function contour(body: BufferGeometry, shell: BufferGeometry) {
  const skin = surface(body), armor = surface(shell);
  if (!skin || !armor) { skin?.geometry.dispose(); armor?.geometry.dispose(); return; }
  const offsets = new Float64Array(rows * columns).fill(NaN);
  const limits = new Float64Array(offsets.length).fill(-maxInward);
  const ray = new Ray();
  for (let row = 0; row < rows; row++) {
    const y = bottom + row * spacing;
    // Leave room for a structured vest. The breast and shoulder regions must
    // not be pulled inward just because the lower torso is oversized.
    const ease = .010 + .004 * MathUtils.smoothstep(y, 1.17, 1.29);
    ray.origin.set(0, y, centerZ);
    for (let column = 0; column < columns; column++) {
      const angle = column * 2 * Math.PI / columns;
      ray.direction.set(Math.sin(angle), 0, Math.cos(angle));
      // Starting inside the torso selects its first surface, not an arm or
      // hand farther along the same ray. The inner shell sets layer spacing.
      const b = skin.tree.raycastFirst(ray, DoubleSide, 0, .25);
      const c = armor.tree.raycastFirst(ray, DoubleSide, 0, .32);
      if (!b || !c) continue;
      const i = row * columns + column;
      offsets[i] = MathUtils.clamp(b.distance + ease - c.distance, -maxInward, maxOutward);
      limits[i] = MathUtils.clamp(b.distance + .006 - c.distance, -maxInward, 0);
    }
  }
  if (!offsets.some(Number.isFinite)) { skin.geometry.dispose(); armor.geometry.dispose(); return; }

  // A narrow inward lacing lip can fall between grid rays. Constrain all four
  // surrounding field samples from its actual radius, so the common warp
  // cannot pull that lip through the body while fitting the broader panel.
  const position = shell.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const x = position.getX(vertex), y = position.getY(vertex), z = position.getZ(vertex) - centerZ;
    const radius = Math.hypot(x, z), amount = fitAmount(y);
    if (radius < .03 || amount <= 1e-6) continue;
    ray.origin.set(0, y, centerZ); ray.direction.set(x / radius, 0, z / radius);
    const hit = skin.tree.raycastFirst(ray, DoubleSide, 0, .25);
    if (!hit) continue;
    const limit = MathUtils.clamp((hit.distance + .004 - radius) / amount, -maxInward, 0);
    const column = Math.floor(((Math.atan2(x, z) + 2 * Math.PI) % (2 * Math.PI)) * columns / (2 * Math.PI));
    const row = Math.floor(MathUtils.clamp((y - bottom) / spacing, 0, rows - 1));
    for (let dy = 0; dy <= 1; dy++) for (let da = 0; da <= 1; da++) {
      const i = Math.min(row + dy, rows - 1) * columns + (column + da) % columns;
      limits[i] = Math.max(limits[i], limit);
    }
  }
  skin.geometry.dispose(); armor.geometry.dispose();

  // Fill only the sampling field across a neckline or laced opening; the
  // garment's actual topology stays open. Empty rows below the hem carry the
  // nearest shell correction to the attached rings and hanging cords.
  const measured = offsets.slice();
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    const i = row * columns + column;
    if (Number.isFinite(measured[i])) continue;
    for (let distance = 1; distance <= columns / 2; distance++) {
      const left = measured[row * columns + (column - distance + columns) % columns];
      const right = measured[row * columns + (column + distance) % columns];
      if (!Number.isFinite(left) && !Number.isFinite(right)) continue;
      offsets[i] = Number.isFinite(left) ? Number.isFinite(right) ? (left + right) / 2 : left : right;
      break;
    }
  }
  const filled = offsets.slice();
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    const i = row * columns + column;
    if (Number.isFinite(filled[i])) continue;
    for (let distance = 1; distance < rows; distance++) {
      const below = row >= distance ? filled[(row - distance) * columns + column] : NaN;
      const above = row + distance < rows ? filled[(row + distance) * columns + column] : NaN;
      if (!Number.isFinite(below) && !Number.isFinite(above)) continue;
      offsets[i] = Number.isFinite(below) ? Number.isFinite(above) ? (below + above) / 2 : below : above;
      break;
    }
  }
  // Smooth the displacement, not the authored leather surface. This retains
  // seams, lip thickness and raised details instead of flattening them.
  for (let pass = 0; pass < 2; pass++) {
    const previous = offsets.slice();
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let da = -1; da <= 1; da++) {
        const weight = (dy === 0 ? 2 : 1) * (da === 0 ? 2 : 1);
        sum += previous[MathUtils.clamp(row + dy, 0, rows - 1) * columns + (column + da + columns) % columns] * weight;
      }
      const i = row * columns + column;
      offsets[i] = Math.max(sum / 16, limits[i]);
    }
  }

  return (x: number, y: number, z: number) => {
    // Keep the already-seated neckline and shoulder attachments. The lower
    // pointed edge keeps its height while following the wearer's waist.
    const fade = fitAmount(y);
    if (!fade) return 0;
    const angle = ((Math.atan2(x, z - centerZ) + 2 * Math.PI) % (2 * Math.PI)) * columns / (2 * Math.PI);
    const column = Math.floor(angle), fraction = angle - column;
    const height = MathUtils.clamp((y - bottom) / spacing, 0, rows - 1), row = Math.floor(height);
    const sample = (r: number) => {
      const base = MathUtils.clamp(r, 0, rows - 1) * columns;
      return cubic(offsets[base + (column - 1 + columns) % columns], offsets[base + column],
        offsets[base + (column + 1) % columns], offsets[base + (column + 2) % columns], fraction);
    };
    const a = offsets[row * columns + column], b = offsets[row * columns + (column + 1) % columns];
    const c = offsets[Math.min(row + 1, rows - 1) * columns + column], d = offsets[Math.min(row + 1, rows - 1) * columns + (column + 1) % columns];
    // Cubic interpolation gives smooth broad contours, but may overshoot a
    // local clearance limit. Retain the neighboring measured range here.
    return MathUtils.clamp(cubic(sample(row - 1), sample(row), sample(row + 1), sample(row + 2), height - row),
      Math.max(-maxInward, Math.min(a, b, c, d)), Math.min(maxOutward, Math.max(a, b, c, d))) * fade;
  };
}

/** Prepare only the five native armor vests once; the actor owns the returned geometries. */
export function fitArmorContour(meshes: readonly SkinnedMesh[], body: BufferGeometry, id: string): BufferGeometry[] {
  const style = /^armor-(0[1-5])$/.exec(id)?.[1];
  if (!style) return [];
  const prefix = `CLOTH_ARMOR_${style}_`, shell = meshes.find(mesh => mesh.name === prefix + "FABRIC");
  if (!shell || shell.geometry.userData.armorContourFit === id) return [];
  const offset = contour(body, shell.geometry);
  if (!offset) return [];
  const warp = warpWardrobeGeometry((x, y, z, target) => {
    target.set(x, y, z);
    const radius = Math.hypot(x, z - centerZ);
    if (radius < .03) return target;
    const scale = Math.max(.03, radius + offset(x, y, z)) / radius;
    return target.set(x * scale, y, centerZ + (z - centerZ) * scale);
  }, undefined, { reuseExactPositions: true });
  const skin = shell.skeleton && prepareArmorSkin(body, shell.skeleton);
  const geometries: BufferGeometry[] = [];
  for (const mesh of meshes) {
    if (!mesh.name.startsWith(prefix) || !mesh.geometry.hasAttribute("position")) continue;
    const source = mesh.geometry, contour = warp(source);
    const geometry = skin ? skin.fit(source, contour) : contour;
    if (!geometry) continue;
    geometry.userData = { ...geometry.userData, armorContourFit: id };
    mesh.geometry = geometry;
    geometries.push(geometry);
  }
  skin?.dispose();
  return geometries;
}
