import { editionSurface } from "./avenskyEditions.ts";
import { DEFAULT_WINDOW_TONE, WINDOW_TONES } from "../../game/preview/windowTones.ts";
import { Color, DoubleSide, MeshBasicMaterial, Material, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D } from "three";
import { FLEET_SURFACES } from "./fleetMaterialLibrary.ts";
import { sportProjectorLimit, sportProjectors } from "./reviewLamps.ts";
import { CLEAR_LAMP_OPACITY, archiveLens, clearLamp, frontCover, finishBareRim, finishWheel, missingWheelFinish } from "./fleetFinish.ts";
import { repairArchiveSupra } from "./assetMaterialRepairs.ts";
import { isCabinWindow, isSolidPanel } from "./normalizedSurfaces.ts";

const patrol = "stage-nissan-gt-r-black-edition";
const supra = "stage-supra-1998";
const protectedPart = /lamp|light|lens|reflector|marker|mirror|indicator|badge|logo|grill|decal|sticker|livery|stripe|numberplate|wiper|seal|gasket|frame|surround|glass[_ .-]?surr|(?:red|amber|ambar|blue|orange)[_ .-]?glass|glass[_ .-]?(?:red|amber|blue|orange)/i;
const pane = /wind[_ .-]?(?:screen|shield)|window|^glass(?:[. _-]?\d+)?$|^wigeon_glass$|(?:front|rear|side|door|roof|clear)[_ .-]?glass/i;
const solid = /paint|body|chassis|bonnet|hood|bumper|fender|carbon|tyre|tire|rubber|wheel|rim|alloy|(?:base|coloured|speculartintg)[_ .-]?material/i;

// One transparent draw also covers both fender indicators. Validate all four
// islands in vehicle space, then shade only the two inner discs on this copy.
function sportCover(root: Object3D, mesh: Mesh) {
  const source = mesh.material;
  if (!(source instanceof MeshStandardMaterial) || source.name !== "Outer_glass" ||
      !source.transparent || source.depthWrite || source.opacity !== .3 || source.alphaTest ||
      source.map || source.alphaMap || source.vertexColors || source.color.getHex() !== 0xffffff) return;
  mesh.updateWorldMatrix(true, false);
  const local = mesh.matrixWorld.clone();
  if (root.parent) local.premultiply(root.parent.matrixWorld.clone().invert());
  if (!sportProjectors(mesh.geometry, local)) return;

  const cover = source.clone(), preset = FLEET_SURFACES["lamp-clear"];
  const key = source.customProgramCacheKey();
  cover.customProgramCacheKey = () => key + "|sport-s-projector-cover";
  cover.onBeforeCompile = function (shader, renderer) {
    source.onBeforeCompile.call(this, shader, renderer);
    shader.uniforms.sportFrame = { value: local };
    shader.uniforms.sportClear = { value: new Color(preset.color) };
    shader.vertexShader = "uniform mat4 sportFrame; varying float sportX;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n sportX = (sportFrame * vec4(position, 1.0)).x;");
    shader.fragmentShader = "uniform vec3 sportClear; varying float sportX;\n" + shader.fragmentShader.replace(
      "#include <lights_physical_fragment>", `
        if (abs(sportX) <= ${sportProjectorLimit}) {
          diffuseColor = vec4(sportClear, ${CLEAR_LAMP_OPACITY});
          roughnessFactor = ${preset.roughness};
        }
        #include <lights_physical_fragment>`);
  };
  return cover;
}

// The Mission front badge is raised trim, sharing its draw call with
// the grille rails. Replace only the center island with three flat faces
// joined to the measured upper, front and lower seam pairs.
function plainGrille(mesh: Mesh) {
  const source = mesh.geometry;
  const pos = source.attributes.position;
  const index = source.index;
  if (mesh.name !== "camryLOD_A_FRONTBUMPER_mm_cab" ||
      pos?.count !== 477 || index?.count !== 1524 ||
      Math.abs(pos.getX(278)+.1363)>.0001 || Math.abs(pos.getX(470)-.1363)>.0001) return;
  const indices: number[] = [];
  for (let i=0; i<index.count; i+=3) {
    const face = [index.getX(i),index.getX(i+1),index.getX(i+2)];
    if (face.some(v => Math.abs(pos.getX(v)) >= .14)) indices.push(...face);
  }
  if (indices.length !== 276) return;
  indices.push(326,277,476, 476,277,469, 278,287,470, 470,287,375, 288,346,376, 376,346,374);
  const copy = source.clone();
  copy.setIndex(indices);
  mesh.geometry = copy;
  return () => {
    if (mesh.geometry === copy) mesh.geometry = source;
    copy.dispose();
  };
}

// A loaded trial owns its hierarchy, but in the world its materials may
// still belong to the GLTF cache. Clone only the affected material slots.
export function prepareTrialSurfaces(id: string, ...roots: Object3D[]) {
  const releaseTrim: Array<() => void> = [];
  const normalized = id.startsWith("review-");
  const owned = new Map<Material, Map<string, MeshStandardMaterial | MeshBasicMaterial>>();
  const saved = new Map<Mesh, Mesh["material"]>();
  for (const root of roots) root.traverse(mesh => {
    if (!(mesh instanceof Mesh) || saved.has(mesh)) return;
    if (id === "review-wrangler-sport-s-1941-2025") {
      const cover = sportCover(root, mesh);
      if (cover) {
        saved.set(mesh, mesh.material);
        mesh.material = cover;
        releaseTrim.push(() => cover.dispose());
        return;
      }
    }
    if (id === "review-camry-stock-car-nascar-2015") {
      const restore = plainGrille(mesh);
      if (restore) releaseTrim.push(restore);
    }
    const multiple = Array.isArray(mesh.material);
    const repair = (source: Material) => {
      if (!(source instanceof MeshStandardMaterial) && !(source instanceof MeshBasicMaterial)) return source;
      if (normalized) {
        const cached = owned.get(source)?.get("edition");
        if (cached) return cached;
        const edition = editionSurface(id, source);
        if (edition) {
          owned.set(source, new Map([["edition", edition]]));
          return edition;
        }
      }
      // A multi-material shell can share a name with its window or badge.
      const part = multiple ? "" : mesh.name;
      const tint = isCabinWindow(id, source.name) ? WINDOW_TONES[DEFAULT_WINDOW_TONE].opacity : undefined;
      const lens = tint === undefined && (frontCover(id, source, mesh.name, !multiple) ||
        id === supra && archiveLens(source.name, part));
      const reflector=id===supra && source.name==="Toyota_Supra_Light_2";
      const panel = normalized && isSolidPanel(source.name) &&
        (source.transparent || source.opacity < 1 || !source.depthWrite || !!source.alphaMap ||
          (source instanceof MeshPhysicalMaterial && source.transmission > 0));
      if (!panel && tint === undefined && !lens && !reflector && (protectedPart.test(source.name) || protectedPart.test(part) || source.alphaTest > 0)) return source;
      const alloy=normalized && source instanceof MeshStandardMaterial && !source.map && !source.vertexColors &&
        !source.normalMap && !source.roughnessMap && !source.metalnessMap && /^(rim|alloy)([_. -]?(face|mat|metal|material))?([_.-]\d+)?$/i.test(source.name);
      const wheel = tint === undefined ? missingWheelFinish(source,part) : undefined;
      if(!wheel && !panel && tint === undefined && id!==patrol && source instanceof MeshBasicMaterial)return source;
      const window = tint !== undefined || (!normalized && (pane.test(source.name) || (!solid.test(source.name) && pane.test(part))));
      // Patrol exports also use generic texture names and unlit interior
      // slots. Keep the alpha-tested cutouts and marked overlays above.
      const body = panel || id === patrol && !window && !/shadow|smoke|glow|transparent|screen|mesh_grate/i.test(source.name+" "+part) &&
        (source.transparent || source.opacity < 1 || !source.depthWrite || source.alphaMap ||
          (source instanceof MeshPhysicalMaterial && source.transmission > 0));
      if (!alloy && !lens && !wheel && !window && !body && id !== supra) return source;
      const role = wheel ?? (lens ? "lens" : window ? "window" : body ? "solid" : "archive");
      let variants = owned.get(source);
      if (!variants) { variants = new Map(); owned.set(source, variants); }
      const previous = variants.get(role);
      if (previous) return previous;
      const material = source.clone();
      variants.set(role, material);
      if (wheel) finishWheel(material,wheel);
      else if(alloy && !window){finishBareRim(material);material.opacity=1;material.transparent=false;material.depthWrite=true;}
      else if (lens) clearLamp(material);
      else if (window || body) {
        material.transparent = window;
        material.opacity = window ? WINDOW_TONES[DEFAULT_WINDOW_TONE].opacity : 1;
        material.depthWrite = !window;
        material.alphaTest = 0;
        material.alphaMap = null;
        if (material instanceof MeshPhysicalMaterial) material.transmission = 0;
        if (panel || tint !== undefined) material.side = DoubleSide;
        if (tint !== undefined) {
          material.map = null;
          material.vertexColors = false;
          material.color.set(WINDOW_TONES[DEFAULT_WINDOW_TONE].color);
        }
        if (window) {
          material.userData.cabinWindow = true;
          material.color.set(WINDOW_TONES[DEFAULT_WINDOW_TONE].color);
          material.side = DoubleSide;
          material.forceSinglePass = true;
          if (material instanceof MeshStandardMaterial) {
            material.metalness = 0;
            material.roughness = .2;
          }
          if (Math.max(material.color.r, material.color.g, material.color.b) < .06) material.color.set("#68747d");
        }
      } else if (material instanceof MeshStandardMaterial) repairArchiveSupra(material);
      return material;
    };
    const original = mesh.material;
    const next = Array.isArray(original) ? original.map(repair) : repair(original);
    if (Array.isArray(next) && Array.isArray(original) ? original.some((m,i) => m !== next[i]) : next !== original) {
      saved.set(mesh, original);
      mesh.material = next;
    }
  });
  return () => {
    for (const [mesh, material] of saved) mesh.material = material;
    for (const variants of owned.values()) for (const material of variants.values()) material.dispose();
    for (const restore of releaseTrim.splice(0)) restore();
    saved.clear();
    owned.clear();
  };
}
