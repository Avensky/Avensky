import {
  FrontSide, MeshPhysicalMaterial, MeshStandardMaterial, Vector3,
  type Material, type Mesh,
} from "three";
import { DEFAULT_WINDOW_TONE, WINDOW_TONES } from "../../game/preview/windowTones.ts";
import { marismaPaint } from "./marismaPaint.ts";
import { clearLamp } from "./fleetFinish.ts";

// The normalized EK9 and E46 both export solid parts in BLEND mode. Use the
// pinned slots, including the two E46 atlases with existing edition masks.
// Keep cutout alpha on the perforations and symbols. Leave lens blending alone.
const palomarSolids = new Set([1, 2, 3, 5, 6, 7, 8, 10, 12]);
const civicSolids = new Set([
  0, 2, 3, 5, 6, 7, 9, 12, 13, 15, 16, 25, 26, 27, 28, 29, 30,
  32, 33, 34, 35, 36, 37, 38, 39, 45, 48, 49, 50, 51, 52, 53, 55, 56,
  57, 60, 61, 62, 63, 65,
]);
// In these slots the normal texture is an all-zero placeholder. Retain the
// authored tyre tread, carbon weave, perforations and brake disc textures.
const blankNormals = new Set([0, 2, 3, 5, 26, 27, 28, 29, 32, 33, 34, 35, 36, 37, 39, 48, 50, 51, 56, 61]);

function solid(material: MeshStandardMaterial) {
  material.transparent = false;
  material.opacity = 1;
  material.alphaMap = null;
  material.alphaTest = 0;
  material.depthWrite = true;
  if (material instanceof MeshPhysicalMaterial) {
    material.transmission = 0;
    material.specularColor.set(0xffffff);
  }
}

// Slot 7 also paints the wing and mirror mounts. Split these two draws
// before caching the body material, without changing the loaded asset.
export function civicHardware(mesh: Mesh) {
  const source = mesh.material;
  if (!(source instanceof MeshStandardMaterial)) return;
  const slot = source.userData.avenlab?.id, node = mesh.userData.avenlab?.id;
  const vertices = mesh.geometry.getAttribute("position")?.count, indices = mesh.geometry.index?.count;
  if (slot === "material_7" && source.name === "EXT_CARPAINT" &&
      ((node === "node_00017" && vertices === 2379 && indices === 12720) ||
       (node === "node_00012" && vertices === 1685 && indices === 9072))) {
    return new MeshStandardMaterial({
      name: "Marisma graphite trim", color: 0x222d34, metalness: .38, roughness: .33, side: source.side,
    });
  }
  if (slot === "material_8" && node === "node_00018" && source.name === "grille" &&
      vertices === 10 && indices === 24 && source.map) {
    const grille = source.clone();
    solid(grille);
    // At 80 repeats the holes collapse to one grey mip at garage zoom.
    // Keep the diamond cutouts readable and isolate their UV transform.
    const grid = source.map.clone();
    grid.repeat.set(28, 28);
    grid.offset.set(0, 0);
    grille.map = grid;
    grille.normalMap = null;
    grille.roughness = .76;
    if (grille instanceof MeshPhysicalMaterial) grille.specularIntensity = .23;
    grille.alphaTest = .35;
    grille.addEventListener("dispose", () => grid.dispose());
    return grille;
  }
}

// Only the ink on the instrument faces, blue battery label and tyre ring.
// Keep the scales, warning icons, tread and moving needles on their own UVs.
function unbrandedAtlas(material: MeshStandardMaterial, slot: number) {
  const condition = slot === 13 ?
    "(p.x > .51 && p.x < .67 && p.y > .785 && p.y < .85) || (p.x > .35 && p.x < .51 && p.y > .88 && p.y < .94)" :
    slot === 25 ? "p.x > .15 && p.x < .85 && p.y > .601 && p.y < .70" :
    slot === 29 ? "(p.x > .215 && p.x < .37 && p.y > .075 && p.y < .14) || (p.x > .225 && p.x < .272 && p.y > .968)" :
    "distance(p, vec2(.5)) > .31";
  material.customProgramCacheKey = () => "civic-clean-atlas-" + slot;
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      #ifdef USE_MAP
        vec2 p = fract(vMapUv);
        bool cleanSurface = ${condition};
        if (cleanSurface) diffuseColor.rgb = ${slot === 25 ? "diffuse * vec3(.02732, .02732, .15293)" : "vec3(.018)"};
      #endif
    `);
    if (slot === 15) shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      vec3 sidewallNormal = normal;
      #include <normal_fragment_maps>
      #ifdef USE_MAP
        if (cleanSurface) normal = sidewallNormal;
      #endif
    `);
  };
}

function clearCover(source: MeshStandardMaterial) {
  const lens = source.clone();
  lens.map = lens.alphaMap = null;
  if (lens instanceof MeshPhysicalMaterial) lens.specularColor.set(0xffffff);
  clearLamp(lens);
  return lens;
}

// The windows and both headlight covers share slot 4. Isolate the one
// front-kit draw before the user tint is applied to the remaining panes.
export function palomarCover(mesh: Mesh) {
  const source = mesh.material;
  if (source instanceof MeshStandardMaterial && source.name === "m:MAT_Glass_013" &&
      mesh.geometry.getAttribute("position")?.count === 566 && mesh.geometry.index?.count === 1890 &&
      mesh.name.includes("SM_FrontKit_")) return clearCover(source);
}

// The calipers and spokes share one 256 px atlas. Both the ink and its
// embossed normals occupy pixels 28–227 by 80–128 on solid #890000.
// The stock silver swatch is separate from the hardware and rotor.
function palomarWheelFinish(m: MeshStandardMaterial) {
  const map = m.map;
  const image = map?.image as { width?: number; height?: number } | undefined;
  if (m.name !== "m:MAT_Tire_Brake_048" || !map || map.flipY || map.channel !== 0 ||
      image?.width !== 256 || image?.height !== 256 || map.offset.lengthSq() ||
      map.repeat.x !== 1 || map.repeat.y !== 1 || map.rotation || !map.matrixAutoUpdate) return;
  m.customProgramCacheKey = () => "palomar-clean-caliper-silver";
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      #ifdef USE_MAP
        vec2 texel = fract(vMapUv) * 256.0;
        if (texel.x >= 26.0 && texel.x < 230.0 && texel.y >= 78.0 && texel.y < 131.0) {
          diffuseColor = vec4(diffuse * vec3(.25016, 0., 0.), opacity);
          normal = nonPerturbedNormal;
        } else if (texel.x >= 128.0 && texel.x < 192.0 && texel.y >= 192.0 &&
                   all(equal(diffuse, vec3(1.0)))) {
          diffuseColor.rgb *= vec3(.45, .49, .53);
          roughnessFactor = max(roughnessFactor, .40);
          metalnessFactor = .68;
        }
      #endif
    `);
  };
}

export function civicPalomarSurface(id: string, source: Material, edition?: MeshStandardMaterial) {
  const palomar = id === "review-bmw-m3-e46-gtr-2005";
  if ((!palomar && id !== "review-civic-ek9-spoon") || !(source instanceof MeshStandardMaterial)) return edition;
  const key = source.userData.avenlab?.id;
  if (typeof key !== "string" || !/^material_\d+$/.test(key)) return edition;
  const slot = Number(key.slice(9));
  if (palomar) {
    if (!palomarSolids.has(slot)) return edition;
    const m = edition ?? source.clone();
    solid(m);
    m.roughness = Math.max(m.roughness, .22);
    if (slot === 5) palomarWheelFinish(m);
    return m;
  }
  if (slot === 18) return clearCover(source);
  if (slot === 10 || slot === 40) {
    const decal = source.clone();
    decal.visible = false;
    return decal;
  }
  if (slot === 11 || slot === 43) {
    // Opposite windings on the inner and outer windshield/quarter panes.
    const pane = source.clone(), tone = WINDOW_TONES[DEFAULT_WINDOW_TONE];
    pane.map = pane.alphaMap = null;
    pane.color.set(tone.color);
    pane.opacity = tone.opacity;
    pane.roughness = tone.roughness;
    pane.metalness = 0;
    pane.side = FrontSide;
    pane.transparent = true;
    pane.depthWrite = false;
    pane.userData.cabinWindow = true;
    if (pane instanceof MeshPhysicalMaterial) {
      pane.transmission = 0;
      pane.specularColor.set(tone.specular);
      pane.specularIntensity = tone.specularIntensity;
    }
    return pane;
  }
  if (!civicSolids.has(slot)) return edition;
  const m = edition ?? source.clone();
  solid(m);
  if (blankNormals.has(slot)) m.normalMap = null;
  if (slot === 38 && m.map) m.alphaTest = .35;
  if (slot === 13 || slot === 15 || slot === 25 || slot === 29) unbrandedAtlas(m, slot);
  if (slot === 15) {
    m.roughness = .86;
    m.metalness = 0;
  }
  // All three chrome maps contain only transparent black. Replace the
  // baked livery, centre emblems and blue calipers with teal and copper.
  if (slot === 0 || slot === 34 || slot === 56 || slot === 7 || slot === 49 || slot === 51 || slot === 61) {
    m.map = m.normalMap = null;
    m.vertexColors = false;
    if (m instanceof MeshPhysicalMaterial) m.specularIntensityMap = null;
    m.color.set(slot === 7 ? 0x087b79 : slot === 49 ? 0x253337 :
      slot === 51 || slot === 61 ? 0xc37948 : slot === 34 ? 0x8a9399 : 0xc7d1d8);
    m.metalness = slot === 7 ? .38 : .74;
    m.roughness = slot === 34 ? .4 : slot === 7 ? .30 : .26;
    if (slot === 7) marismaPaint(m);
  }
  return m;
}

// Two independent side pipes are embedded in the same draw as the arches
// and rear hardware. These four inclusive ranges cover the 364 pipe vertices
// of node_00031, including UV seams. The side recess already has a closed
// inner wall with two coincident centre vertices.
const outlets = [[1425, 1460], [3246, 3353], [4102, 4281], [4551, 4590]] as const;
export function fitPalomarExhaust(mesh: Mesh) {
  const g = mesh.geometry, p = g.getAttribute("position");
  if (Array.isArray(mesh.material) || mesh.material.name !== "m:MAT_Details_MAT_025" ||
      !mesh.name.includes("SM_RearKit_") || p?.count !== 5816 || g.index?.count !== 16650 ||
      g.getAttribute("normal")?.count !== p.count || g.hasAttribute("tangent")) return;
  if ([4593, 4615].some(i => Math.abs(p.getX(i) + .759275) > .00001)) return;
  for (const [first, last] of outlets) for (let i = first; i <= last; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (!(x > -.892 && x < -.787 && y > -.307 && y < -.088 && z > -.12 && z < -.041)) return;
  }
  const copy = g.clone(), pos = copy.getAttribute("position"), normals = copy.getAttribute("normal");
  const n = new Vector3();
  for (const [first, last] of outlets) for (let i = first; i <= last; i++) {
    // The export is Z-down, +Y forward. Turn the tips rearward, straighten
    // their rake, extend the necks and bend them up into the undertray.
    const d = p.getX(i) + .888;
    const stretch = d > .008 ? 3 : 1, rise = d > .048 ? 1.62 : 0;
    pos.setXYZ(i, -.365 - (p.getY(i) + .216) + .396 * d,
      -2.18 + d + 2 * Math.max(0, d - .008), p.getZ(i) + .008 - rise * (d - .048));
    n.fromBufferAttribute(normals, i);
    n.set(-n.y, (n.x + .396 * n.y + rise * n.z) / stretch, n.z).normalize();
    normals.setXYZ(i, n.x, n.y, n.z);
  }
  // Flatten the two halves of the former outlet pocket and sample the
  // surrounding silver trim swatch. Darken the tube bores, leaving the
  // machined lip and the exterior tube on their original atlas texels.
  const uv = copy.getAttribute("uv");
  for (const [first, last] of [[4591, 4603], [4613, 4629]]) for (let i = first; i <= last; i++) {
    if (i === 4593 || i === 4615) pos.setX(i, -.845);
    normals.setXYZ(i, -1, 0, 0);
    uv?.setXY(i, .69, .35);
  }
  if (uv) for (const [first, last] of [[1425, 1460], [3246, 3263], [3300, 3317], [4551, 4590]]) {
    for (let i = first; i <= last; i++) uv.setXY(i, .06, .84);
  }
  copy.computeBoundingBox();
  copy.computeBoundingSphere();
  mesh.geometry = copy;
  return () => {
    if (mesh.geometry === copy) mesh.geometry = g;
    copy.dispose();
  };
}

// The Palomar packs three mirror faces into two large trim draws. Confirm
// the actual islands before overriding their finish in the existing pass.
export function palomarMirrors(mesh: Mesh) {
  const source = mesh.material, { index, attributes: { position, normal } } = mesh.geometry;
  if (!(source instanceof MeshStandardMaterial) || source.name !== "m:MAT_Details_MAT_025" ||
      source.userData.avenlab?.id !== "material_1" || !normal || !index) return;
  const outside = position?.count === 474 && index.count === 1152;
  if (!outside && !(position?.count === 19053 && index.count === 53580)) return;
  const [lo, hi, start, end] = outside ? [209,282,369,579] : [7248,7261,15561,15597];
  for (let i = start; i < end; i++) {
    const v = index.getX(i);
    if (v < lo || v > hi || !(normal.getY(v) < -.9)) return;
    if (outside ? Math.abs(position.getX(v)) < .78 : Math.abs(position.getX(v)) > .14) return;
  }
  const face = source.clone();
  solid(face);
  face.roughness = Math.max(face.roughness, .22);
  face.userData.mirrorMask = "palomarFace";
  face.userData.mirrorVertices = [lo, hi];
  face.customProgramCacheKey = () => "palomar-mirror-" + lo;
  face.onBeforeCompile = shader => {
    shader.vertexShader = "varying float palomarFace;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `#include <begin_vertex>
      palomarFace = (gl_VertexID >= ${lo} && gl_VertexID <= ${hi}) ? 1. : 0.;`);
    shader.fragmentShader = "varying float palomarFace;\n" + shader.fragmentShader.replace(
      "#include <lights_physical_fragment>", `
        if (palomarFace > .5) {
          diffuseColor.rgb = vec3(.72,.78,.84);
          metalnessFactor = .95;
          roughnessFactor = .055;
          totalEmissiveRadiance = vec3(0.);
        }
        #include <lights_physical_fragment>`);
  };
  return face;
}
