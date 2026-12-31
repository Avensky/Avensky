import { Mesh, MeshStandardMaterial } from "three";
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

// The instrument, engine and bottle markings share their atlases with working
// gauges and warning labels. Mask only the measured print in glTF pixel space,
// including its metal and roughness imprint. Leave the shared textures intact.
const printFits = new Map<string, readonly [
  slot: string, vertices: number, indices: number, probe: number, u: number, v: number,
]>([
  ["Object_1373001_4", ["EngineA", 25846, 50931, 16973, .926606, .771350]],
  ["Object_1373001_9", ["InteriorA", 16327, 41235, 96, .318431, .150733]],
  ["Object_1373001_16", ["ManufacturerPlateA", 25, 84, 0, .991650, .064692]],
  ["Object_1373001_18", ["TexturedA", 1144, 2847, 99, .558039, .947413]],
]);

function coverPrint(mesh: Mesh) {
  const fit = printFits.get(mesh.name), source = mesh.material;
  if (!fit || !mesh.visible || !(source instanceof MeshStandardMaterial) || !source.map) return;
  const [slot, vertices, indices, probe, u, v] = fit;
  const { attributes: { position, uv }, index, groups } = mesh.geometry;
  if (source.name !== "rNissan_SkylineGTRR34F2_1999" + slot + "_Material1" || groups.length ||
      position?.count !== vertices || uv?.count !== vertices || index?.count !== indices ||
      Math.abs(uv.getX(probe)-u) > .0001 || Math.abs(uv.getY(probe)-v) > .0001) return;

  const copy = source.clone();
  if (slot === "ManufacturerPlateA") {
    // Plain backing while the player's separate registration is mounting.
    copy.map = copy.metalnessMap = copy.roughnessMap = null;
    copy.color.setHex(0x202329);
    copy.metalness = .12;
    copy.roughness = .52;
  } else {
    const prior = source.onBeforeCompile, key = source.customProgramCacheKey();
    copy.customProgramCacheKey = () => key + "|skyline-print-v1-" + slot;
    copy.onBeforeCompile = function(shader, renderer) {
      prior.call(this, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace("#include <metalnessmap_fragment>", `
        #include <metalnessmap_fragment>
        #ifdef USE_MAP
          vec2 p = fract(vMapUv) * ${slot === "TexturedA" ? "vec2(256.,128.)" : "vec2(512.)"};
          ${slot === "InteriorA" ? `
            // Steering pad and five dial faces, excluding ticks and units.
            bool pad = p.x < 165. && p.y > 31. && p.y < 117.;
            // One pillar needle extends into the print. Retain its tip.
            bool needle = p.x > 215. && p.x < 221. && p.y < 412.;
            bool pillar = p.y > 405. && p.y < 419. &&
              ((p.x > 206. && p.x < 229. && !needle) || (p.x > 323. && p.x < 346.));
            bool dial = pillar || (p.x > 464. && p.x < 498. && p.y > 122. && p.y < 138.) ||
                        (p.x > 469. && p.x < 502. && p.y > 242. && p.y < 258.) ||
                        (p.x > 464. && p.x < 499. && p.y > 355. && p.y < 371.);
            if (pad || dial) {
              diffuseColor.rgb = diffuse * (pad ? .021 : .89);
              metalnessFactor = metalness * (pad ? .15 : .94);
              roughnessFactor = roughness;
            }
          ` : slot === "TexturedA" ? `
            if (p.x > 3. && p.x < 165. && p.y > 52. && p.y < 123.)
              diffuseColor.rgb = diffuse * .89;
          ` : `
            // Manufacturer, model and supplier print on the under-hood tags.
            if ((p.x > 475. && p.x < 507. && p.y > 318. && p.y < 392.) ||
                (p.x > 95. && p.x < 136. && p.y > 174. && p.y < 188.) ||
                (p.x > 154. && p.x < 174. && p.y > 193. && p.y < 219.) ||
                (p.x > 296. && p.x < 322. && p.y > 195. && p.y < 203.) ||
                (p.x > 317. && p.x < 337. && p.y > 171. && p.y < 185.) ||
                (p.x > 343. && p.x < 451. && p.y > 281. && p.y < 294.) ||
                (p.x > 360. && p.x < 445. && p.y > 195. && p.y < 206.) ||
                (p.x > 438. && p.x < 465. && p.y > 378. && p.y < 386.)) {
              diffuseColor.rgb = diffuse * .2;
              metalnessFactor = .12;
              roughnessFactor = .78;
            }
          `}
        #endif
      `);
    };
  }
  mesh.material = copy;
  return () => {
    if (mesh.material === copy) mesh.material = source;
    copy.dispose();
  };
}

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
  const print = coverPrint(mesh);
  const geometry = removeMarkIslands(mesh, marks.get(mesh.name), "preserve") ?? smoothSkylinePaint(mesh);
  if (!print) return geometry;
  return () => { geometry?.(); print(); };
}
