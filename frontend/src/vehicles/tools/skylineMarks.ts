import { Mesh } from "three";
import { removeMarkIslands, type MarkFit } from "./markIslands.ts";
import { smoothSkylinePaint } from "./skylineNormals.ts";

// Removing the printed badge leaves a raised R in the same draw as the
// wheel arches. Its final triangle follows a different piece of trim.
const marks = new Map<string, MarkFit>([
  ["Object_1373001_3", ["rNissan_SkylineGTRR34F2_1999Coloured_Material1", 11073, 31164, [
    [9973, 10249, 10638, 10991, -.036, .036, -.089, -.034, 2.184, 2.201],
    [10295, 10296, 10986, 10990, -.036, .036, -.089, -.034, 2.184, 2.201],
  ]]],
  // The headrest label shares the interior atlas with the instruments.
  ["Object_1373001_9", ["rNissan_SkylineGTRR34F2_1999InteriorA_Material1", 16327, 41235, [
    [1409, 1411, 1363, 1367, -.437, -.274, .376, .431, -.390, -.384],
  ]]],
]);

export function finishSkyline(mesh: Mesh) {
  // The outer pane is double-sided. A second layer of tinted inner faces
  // makes the cabin darker on the road than in the garage.
  const windowSlot = "rNissan_SkylineGTRR34F2_1999Window_Material1";
  if (mesh.visible && !mesh.children.length && !Array.isArray(mesh.material) &&
      mesh.material.name === windowSlot + ".001" && mesh.geometry.index?.count === 654 &&
      mesh.parent?.children.some(other => other instanceof Mesh && other.visible &&
        other.material.name === windowSlot && other.geometry.index?.count === 1578)) {
    mesh.visible = false;
    return () => { mesh.visible = true; };
  }
  // Mirror panes share the grille draw and the steering wheel shares the
  // cabin draw. Both still use their exported triangle ranges after cleanup.
  return removeMarkIslands(mesh, marks.get(mesh.name), "preserve") ?? smoothSkylinePaint(mesh);
}
