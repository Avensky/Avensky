import type { Mesh } from "three";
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
  return removeMarkIslands(mesh, marks.get(mesh.name)) ?? smoothSkylinePaint(mesh);
}
