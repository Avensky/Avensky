import { isSolidPanel } from "./normalizedSurfaces.ts";
import { a91Id, grSupraInstalled } from "../grSupraInstalled.ts";
import { applyStockRubber } from "./stockRubber.ts";
import { fitBrzFuelDoor } from "./brzFuelDoor.ts";
import { prepareRegisteredAlloys } from "./factoryAlloyFinish.ts";
import { isBrzFactoryRim } from "./brzRimFinish.ts";
import { fitVehicleMirrors } from "./vehicleMirrors.ts";
import { fitTimecarMolding } from "./timecarMolding.ts";
import { fitAdventureSurfaces } from "./adventureSurfaces.ts";
import { fitCx30Surfaces } from "./cx30Surfaces.ts";
import { fitCharger70Surfaces } from "./charger70Surfaces.ts";
import { fitSupra98Surfaces } from "./supra98Surfaces.ts";
import { cleanRoadMarks } from "./roadIdentity.ts";
import { separateOpticalGlass } from "./sportsOptics.ts";
import { finishReflection, reflectionRole } from "./fleetReflections.ts";
import {garageSurfaces} from "./garageSurfaces.ts";
import { WINDOW_TONES, DEFAULT_WINDOW_TONE, type WindowTone } from "../../game/preview/windowTones.ts";
import { fitMarussiaSurfaces } from "./marussiaSurfaces.ts";
import { fitWheelWells } from "./wheelWell.ts";
import { fitFactoryWheels } from "./factoryWheelFit.ts";
import { archiveLens, clearLamp, frontCover, finishBareRim, finishDarkAlloy, finishWheel, missingWheelFinish } from "./fleetFinish.ts";
import { ae86DetailSlot, applyAe86Details } from "./ae86Details.ts";
import {prepareLampLenses} from "./lampLenses.ts";
import { repairArchiveSupra, repairAe86Material, repairSupraHighlights } from "./assetMaterialRepairs.ts";
import { Color, DoubleSide, Group, Material, MathUtils, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D } from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";

export const CAMARO_GLASS_PARTS = new Set([
  "SUNROOF_window", "FRONT_windows", "WINDSHIELD", "REAR_WINDOW",
  "RIGHT_QUARTER_WINDOW", "LEFT_QUARTER_WINDOW", "LEFT_WINDOW", "RIGHT_WINDOWS",
]);
const camaroGlassNames = new Set([...CAMARO_GLASS_PARTS].map(name => name.toLowerCase()));
export type MaterialRepairModel = string;

export function isSupraWindowMaterial(name: string) {
  const lower = name.toLowerCase();
  // Window meshes also contain seals and lamp slots; never turn the whole mesh into glass.
  return !lower.includes("surr") && !lower.includes("red_glass") && /window(?:inside)?_material/.test(lower);
}
function isCamaroWindow(object: Object3D) {
  for (let current: Object3D | null = object; current; current = current.parent) {
    if (camaroGlassNames.has(String(current.userData.name ?? current.name).toLowerCase())) return true;
  }
  return false;
}

// Two low-resolution quads sit over intact painted front fenders. The grille
// and rear badge share their atlas, so only hide this leaf on visual clones.
export function isCamaroFenderDecal(mesh: Mesh) {
  return mesh.name === "BODY_badges" && !mesh.children.length &&
    !Array.isArray(mesh.material) && mesh.material.name === "badges.001" &&
    mesh.geometry.index?.count === 12;
}

const camaroNonOpaqueNames = /window|windshield|windscreen|glass|mirror|head.?light|tail.?light|lamp|lens|indicator|turn.?signal|reflector|marker/i;
const camaroBodyPaintName = /^ext(?:\.\d+)?$/i;
const camaroSurfaceNames = /(?:^|[\s_.:/-])(body|wheel|wheels|tire|tires|tyre|tyres|rim|rims|alloy|hub|rubber|chassis)(?:$|[\s_.:/-])/i;
function isCamaroOpaqueSurface(source: Material, object: Object3D) {
  const names = [source.name];
  for (let current: Object3D | null = object; current; current = current.parent) {
    names.push(current.name, String(current.userData.name ?? ""));
  }
  const combined = names.join(" ");
  // The Camaro badge atlas and grille share a transparent cutout material with 75% empty texels.
  if (camaroNonOpaqueNames.test(combined) || /badge|decal/i.test(source.name)) return false;
  const namedBodyOrWheel = camaroBodyPaintName.test(source.name) || camaroSurfaceNames.test(combined);
  const authoredAlpha = source.transparent || source.opacity < 1 || source.alphaTest > 0;
  return namedBodyOrWheel || authoredAlpha;
}
function forceOpaqueSurface(material: Material) {
  material.transparent = false;
  material.opacity = 1;
  material.depthWrite = true;
  material.alphaTest = 0;
  material.needsUpdate = true;
  return material;
}

const nonWindowGlass = /(?:red|amber|ambar|orange|oarnge|blue)_?glass|glass_?surr|surround|frame|mirror|lamp|light|lens|instrument/i;
/** Vehicle windows start with the neutral tinted-glass profile. Lamp
 * covers, mirrors, and colored marker lenses keep their authored materials. */
export function isVehicleWindowMaterial(name: string, object?: Object3D, model?: string) {
  // WINDSHIELD_WIPERS is opaque hardware, even though its assembly name
  // contains "windshield". Do not tint the rubber into disappearing glass.
  if (/wiper/i.test(object?.name ?? "")) return false;
  // Window assemblies can also contain black seals, opaque frames and adjacent trim.
  if (model === "brz" && (/^black/i.test(name) || name === "window13" || /_FRAME$/.test(object?.name ?? ""))) return false;
  // These exported slots are cabin windows. Adjacent glass_clear, lamps
  // and the chrome in the same GLTF node must keep their own materials.
  if (model === "cx30") return name === "windowglass" || name === "sunroof_glass";
  if ((model === "sierra" && name === "glass") || (model === "mini" && name === "RoofGlass") ||
      (model === "landcruiser" && name === "roof_glass")) return true;
  if (model === "supra-1998" && name === "wigeon_glass") return true;
  // The factory AE86 exports its cabin glazing in the exact Glass assembly.
  // Keep the original slot identity through both the live rig and garage clone.
  if (model === "ae86" && object) {
    for (let part: Object3D | null = object; part; part = part.parent) {
      if (part.name !== "Glass") continue;
      if (nonWindowGlass.test(name) || /rubber|seal|trim|plastic|chrome|metal|opaque/i.test(name)) return false;
      return /^glass(?:[._ -]?\d+)*$/i.test(name) ||
        /window|windshield|windscreen|wind_screen/i.test(name) || object.name === "Glass";
    }
  }
  if (model === "camaro" && /^black_glass/i.test(name)) return false;
  if (model === "camaro" && object && isCamaroWindow(object)) return true;
  if (nonWindowGlass.test(name)) return false;
  const candidates = [name, object?.name ?? ""];
  return candidates.some(value => /window|windshield|windscreen|wind_screen|windowglass/i.test(value));
}

function asPhysicalGlass(source: Material) {
  let material: MeshPhysicalMaterial;
  if(source instanceof MeshPhysicalMaterial)material=source.clone();
  else if(source instanceof MeshStandardMaterial)material=new MeshPhysicalMaterial({
    color:source.color,map:source.map,emissive:source.emissive,emissiveMap:source.emissiveMap,
    roughness:source.roughness,roughnessMap:source.roughnessMap,metalness:source.metalness,metalnessMap:source.metalnessMap,
    normalMap:source.normalMap,normalScale:source.normalScale,aoMap:source.aoMap,aoMapIntensity:source.aoMapIntensity,
    alphaMap:source.alphaMap,transparent:source.transparent,opacity:source.opacity,alphaTest:source.alphaTest,
    side:source.side,depthWrite:source.depthWrite,depthTest:source.depthTest,wireframe:source.wireframe,
  });
  else {
    const clone=source.clone();
    if(clone instanceof MeshPhysicalMaterial)material=clone;
    else if(clone instanceof MeshStandardMaterial)material=new MeshPhysicalMaterial({color:clone.color,map:clone.map,emissive:clone.emissive,emissiveMap:clone.emissiveMap,roughness:clone.roughness,metalness:clone.metalness,alphaMap:clone.alphaMap,transparent:clone.transparent,opacity:clone.opacity,side:clone.side});
    else return clone;
  }
  material.name = source.name;
  material.color.set(WINDOW_TONES[DEFAULT_WINDOW_TONE].color);
  material.transparent = true;
  material.opacity = WINDOW_TONES[DEFAULT_WINDOW_TONE].opacity;
  material.depthWrite = false;
  material.alphaTest = 0;
  material.roughness = 0.12;
  material.metalness = 0;
  material.ior = 1.45;
  material.transmission = 0;
  material.side = DoubleSide;
  material.forceSinglePass = true;
  material.needsUpdate = true;
  return material;
}

// Used by both the complete-GLB preview and the runtime TSX rigs. Textures and
// geometry remain shared; only materials belong to a particular vehicle instance.
export function createVehicleMaterial(source: Material, glass: boolean, model: MaterialRepairModel): Material {
  if (glass) return separateOpticalGlass(asPhysicalGlass(source), model);
  const material = source.clone();
  const reflection = reflectionRole(model, source);
  if (reflection && material instanceof MeshStandardMaterial) {
    finishReflection(material, reflection);
    return material;
  }
  if (material instanceof MeshStandardMaterial && model !== "ae86") {
    // GLBs contain widely varying HDR chrome defaults. Keep each model's
    // textures and color, but prevent mirror-sharp highlights in the shared
    // showroom and portrait pipeline.
    material.roughness = Math.max(material.roughness, material.metalness >= 0.5 ? 0.24 : 0.16);
    material.metalness = Math.min(material.metalness, 0.88);
    if (material instanceof MeshPhysicalMaterial) {
      // The CX-30 exporter gave its solid slots (including tires, seats and
      // rims) full optical transmission. Its glass uses separate BLEND slots.
      if (model === "cx30" && !material.transparent && !material.alphaTest &&
          material.transmission === 1 && !/glass/i.test(material.name)) material.transmission = 0;
      material.specularIntensity = Math.min(material.specularIntensity, 1);
      material.specularColor.setRGB(Math.min(1, material.specularColor.r), Math.min(1, material.specularColor.g), Math.min(1, material.specularColor.b));
      material.clearcoatRoughness = Math.max(material.clearcoatRoughness, 0.2);
    }
  }
  if (model === "brz" && isBrzFactoryRim(material)) finishDarkAlloy(material);
  if (model === "supra") repairSupraHighlights(material);
  if (model === "supra-1998") repairArchiveSupra(material);
  material.needsUpdate = true;
  return material;
}

// The BRZ exports a second tint sheet on each pane. Blending both at 50%
// obscures 75% of the cabin.
// Keep the double-sided base pane intact, including its unpaired edges.
function redundantWindow(mesh: Mesh, model: string) {
  if (!mesh.parent || mesh.children.length || Array.isArray(mesh.material)) return false;
  const slot = mesh.material.name;
  if (model === "brz" && /^(?:window|Color_B02_1)$/.test(slot) &&
      /^(?:(?:REAR_)?WINDSHIELD|WINDOW_(?:FRONT_|REAR_)?(?:LEFT|RIGHT))_TINT$/.test(mesh.name)) {
    const pane = mesh.name.slice(0, -5);
    return mesh.parent.children.some(other => other instanceof Mesh && other.visible &&
      other.name === pane && other.material.name === slot);
  }
  return false;
}

export function prepareVehicleVisual(scene: Group, model: string, options?: { deferTimecarMolding?: boolean }) {
  // The factory donor owns its lens, trim, mirror and badge bindings.
  if (model === "supra" && grSupraInstalled) model = a91Id;
  // Clone the complete scene, including wheel collections beside VEHICLE_ROOT.
  const root = cloneSkeleton(scene) as Group;
  if (model === "brz") fitBrzFuelDoor(root);
  fitFactoryWheels(root, model);
  const releaseWells=fitWheelWells(root,model);
  const materials = new Set<Material>();
  const glassMaterials = new Set<MeshPhysicalMaterial>();
  // Every vehicle receives instance-owned materials, one shared mapping for
  // windows, and the same highlight calibration. Texture maps remain intact.
  const cache = new Map<Material, Map<string, Material>>();
  root.traverse(object => {
    if (!(object instanceof Mesh)) return;
    if (redundantWindow(object, model)) object.visible = false;
    if (model === "camaro" && isCamaroFenderDecal(object)) object.visible = false;
    const repair = (source: Material) => {
      const lens=frontCover(model, source, object.name, !Array.isArray(object.material)) || model==="supra-1998" && archiveLens(source.name,object.name);
      // These two exports reuse roof paint and black body paint on the spokes.
      // Split only the wheel variant, leaving the original trim and tire maps intact.
      const spoke=/^SPIN_(?:FL|FR|RL|RR)_GEO/i.test(object.name) &&
        ((model==="landcruiser" && source.name==="roof_secondary") ||
         (model==="sierra" && source.name==="BlackPaint"));
      const wheel=spoke ? "alloy" : model==="ae86" || model==="brz" && isBrzFactoryRim(source) ? undefined : missingWheelFinish(source,object.name);
      const glass = !lens && isVehicleWindowMaterial(source.name, object, model) || (model === "supra" && isSupraWindowMaterial(source.name));
      const opaqueCamaroSurface = model === "camaro" && !glass && isCamaroOpaqueSurface(source, object);
      const detail = model === "ae86" && !glass ? ae86DetailSlot(object, source) : undefined;
      const role = detail ?? wheel ?? (lens ? "lens" : glass ? "glass" : opaqueCamaroSurface ? "camaro-opaque" : "surface");
      let variants = cache.get(source);
      if (!variants) { variants = new Map(); cache.set(source, variants); }
      let material = variants.get(role);
      if (!material) {
        material = createVehicleMaterial(source, glass, model);
        if (lens) clearLamp(material);
        if (wheel) finishWheel(material,wheel);
        if (spoke && model==="sierra" && material instanceof MeshStandardMaterial)material.color.set("#626f7d");
        if(!wheel && !lens && !glass && model!=="ae86")finishBareRim(material);
        if(model==="charger70" && source.name==="Coloured" && material instanceof MeshStandardMaterial)
          garageSurfaces(material,model,"blower");
        // A91 packs surface detail into the alpha of its wheel maps.
        // Preserve those textures without blending the spokes and tires.
        if (opaqueCamaroSurface || (model === a91Id && isSolidPanel(source.name))) forceOpaqueSurface(material);
        if (!glass && model === "ae86") repairAe86Material(material);
        variants.set(role, material); materials.add(material);
        if (glass && material instanceof MeshPhysicalMaterial) glassMaterials.add(material);
      }
      if (detail) applyAe86Details(object, detail, material);
      return material;
    };
    object.material = Array.isArray(object.material) ? object.material.map(repair) : repair(object.material);
  });
  const releaseMarks = cleanRoadMarks(root, model);
  const releaseMarussia=fitMarussiaSurfaces(model,root);
  const releaseLenses=prepareLampLenses(root, model);
  const releaseSupra = model === "supra-1998" ? fitSupra98Surfaces(root) : undefined;
  const releaseAdventure = fitAdventureSurfaces(model, root);
  // The workshop needs the original triangle ranges until it separates the doors.
  const releaseMolding = model === "timecar" && !options?.deferTimecarMolding ? fitTimecarMolding(root) : undefined;
  const releaseCx30 = fitCx30Surfaces(model, root);
  const releaseCharger70 = fitCharger70Surfaces(model, root);
  const releaseMirrors = fitVehicleMirrors(root, model);
  const releaseAlloys = prepareRegisteredAlloys(model, [root]);
  const releaseRubber = applyStockRubber(root,model);
  return { root, materials, glassMaterials, dispose: () => {
    releaseRubber();
    releaseAlloys?.();
    releaseMirrors?.();
    releaseCharger70?.();
    releaseCx30?.();
    releaseMolding?.();
    releaseAdventure?.();
    releaseSupra?.();
    releaseLenses();
    releaseMarussia?.();
    releaseMarks?.();
    releaseWells?.();
    for (const material of materials) material.dispose();
  } };
}

const interiorTint = new Color(0xffffff);
const tintColors = Object.fromEntries(Object.entries(WINDOW_TONES).map(([key,t])=>[key,new Color(t.color)]));
export function updateVehicleGlass(materials: Iterable<MeshPhysicalMaterial>, firstPerson: boolean, alpha: number) {
  for (const material of materials) {
    const tone: WindowTone = material.userData.exteriorTone ?? DEFAULT_WINDOW_TONE;
    material.opacity = MathUtils.lerp(material.opacity, firstPerson ? 0.08 : WINDOW_TONES[tone].opacity, alpha);
    material.ior = MathUtils.lerp(material.ior, firstPerson ? 1 : WINDOW_TONES[tone].ior, alpha);
    material.color.lerp(firstPerson ? interiorTint : tintColors[tone], alpha);
  }
}
