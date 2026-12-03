import { DoubleSide, MathUtils, Ray, Vector3, type BufferGeometry, type SkinnedMesh } from "three";
import { rebuildShortSkirtFabricNormals } from "./shortSkirtFabric";
import { wardrobeCoverageSurface } from "./wardrobeCoverage";
import { fitHangingCuffs, gownLegJoints, sewnLining as lining, weightGownSkirt } from "./gownDrape";

const contrastPanel = "CLOTH_MEDIEVAL_02_0_0";
const overdress = "CLOTH_MEDIEVAL_02_1_1";

/** Skin continuously enclosed by the sewn-in shorts or the front of the elbow binding. */
export function insideBellGown(point: Vector3) {
  const across = Math.abs(point.x);
  return (across < .212 && point.y > .72 && point.y < 1.02)
    || (across > .26 && across < .355 && point.y > 1.095 && point.y < 1.212 && point.z > -.02 && point.z < .085);
}

function fitSkirtLayers(mesh: SkinnedMesh, geometry: BufferGeometry, shell?: ReturnType<typeof wardrobeCoverageSurface>) {
  const ray = new Ray();
  const source = mesh.geometry;
  const position = geometry.getAttribute("position");
  const lowerJoints = gownLegJoints(mesh);
  if (!lowerJoints) return;
  const isLining = mesh.name === lining, insetPanel = mesh.name === contrastPanel;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    // The contrast mesh contains both the inset panels and the two separate sleeves.
    if (insetPanel && Math.abs(x) > .18) continue;
    const radius = Math.hypot(x, z - .018);
    const bodice = MathUtils.smoothstep(y, .86, 1.08) * (1 - MathUtils.smoothstep(y, 1.30, 1.365))
      * (1 - MathUtils.smoothstep(Math.abs(x), .122, .16));
    const clearance = isLining ? -.29 * radius : (insetPanel ? -.004 : .004) * bodice;
    if (radius && clearance) position.setXYZ(i, x + x / radius * clearance, y, z + (z - .018) / radius * clearance);
    if (insetPanel && y < 1.11) {
      // The long inserts end at the folded lips of the outer cloth. Give their
      // side edges an underlap so a stride cannot open a slit between vertices.
      const seam = MathUtils.smoothstep(Math.abs(x), .025, .078) * (1 - MathUtils.smoothstep(y, .98, 1.11));
      position.setX(i, position.getX(i) + Math.sign(x) * .011 * seam);
      const side = Math.sign(z - .018);
      let depth = (position.getZ(i) - .018) * side - .005 * seam;
      if (seam && shell) {
        ray.origin.set(position.getX(i), y, .018);
        ray.direction.set(0, 0, side);
        const lip = shell.raycastFirst(ray, DoubleSide);
        if (lip) depth = Math.min(depth, lip.distance - .009);
      }
      position.setZ(i, .018 + side * depth);
    }
    if (y >= 1.045) continue;
    // A continuous weight field across the three overlapping layers keeps both skirt
    // seams together while the hips and knees bend. Preserve the authored upper bodice.
    weightGownSkirt(geometry, i, x, y, lowerJoints);
  }
  rebuildShortSkirtFabricNormals(source, geometry);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

export function fitBellSleeveGown(meshes: readonly SkinnedMesh[]) {
  const names = [contrastPanel, overdress, lining];
  const parts = meshes.filter(mesh => names.includes(mesh.name));
  const outer = parts.find(mesh => mesh.name === overdress);
  const shell = outer && wardrobeCoverageSurface(outer.geometry, [.09, 1.12]);
  const geometries = parts.map(mesh => {
    const geometry = mesh.geometry.clone();
    fitSkirtLayers(mesh, geometry, shell);
    mesh.geometry = geometry;
    return geometry;
  });
  shell?.geometry.dispose();
  const sleeves = parts.find(mesh => mesh.name === contrastPanel);
  const lined = names.every(name => parts.some(mesh => mesh.name === name));
  return { geometries, lined, disposeCuffs: sleeves && fitHangingCuffs([sleeves], .30) };
}
