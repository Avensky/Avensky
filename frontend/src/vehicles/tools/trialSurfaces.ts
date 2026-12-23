import { editionSurface } from "./avenskyEditions.ts";
import { DEFAULT_WINDOW_TONE, WINDOW_TONES } from "../../game/preview/windowTones.ts";
import { DoubleSide, MeshBasicMaterial, Material, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D } from "three";
import { archiveLens, clearLamp, frontCover, finishBareRim, finishWheel, missingWheelFinish } from "./fleetFinish.ts";
import { repairArchiveSupra } from "./assetMaterialRepairs.ts";
import { isCabinWindow, isSolidPanel } from "./normalizedSurfaces.ts";

const patrol = "stage-nissan-gt-r-black-edition";
const supra = "stage-supra-1998";
const protectedPart = /lamp|light|lens|reflector|marker|mirror|indicator|badge|logo|grill|decal|sticker|livery|stripe|numberplate|wiper|seal|gasket|frame|surround|glass[_ .-]?surr|(?:red|amber|ambar|blue|orange)[_ .-]?glass|glass[_ .-]?(?:red|amber|blue|orange)/i;
const pane = /wind[_ .-]?(?:screen|shield)|window|^glass(?:[. _-]?\d+)?$|^wigeon_glass$|(?:front|rear|side|door|roof|clear)[_ .-]?glass/i;
const solid = /paint|body|chassis|bonnet|hood|bumper|fender|carbon|tyre|tire|rubber|wheel|rim|alloy|(?:base|coloured|speculartintg)[_ .-]?material/i;

// A loaded trial owns its hierarchy, but in the world its materials may
// still belong to the GLTF cache. Clone only the affected material slots.
export function prepareTrialSurfaces(id: string, ...roots: Object3D[]) {
  const normalized = id.startsWith("review-");
  const owned = new Map<Material, Map<string, MeshStandardMaterial | MeshBasicMaterial>>();
  const saved = new Map<Mesh, Mesh["material"]>();
  for (const root of roots) root.traverse(mesh => {
    if (!(mesh instanceof Mesh) || saved.has(mesh)) return;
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
      const lens=frontCover(id,source,part) || id===supra && archiveLens(source.name,part);
      const reflector=id===supra && source.name==="Toyota_Supra_Light_2";
      const tint = isCabinWindow(id, source.name) ? WINDOW_TONES[DEFAULT_WINDOW_TONE].opacity : undefined;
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
    saved.clear();
    owned.clear();
  };
}
