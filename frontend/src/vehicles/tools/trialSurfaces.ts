import { applyStockRubber } from "./stockRubber.ts";
import { prepareMiataWheels } from "./miataWheels.ts";
import { fitMiataExhaust } from "./miataExhaust.ts";
import { prepareAmbulanceSurfaces, shvanAmbulance, vitoAmbulance } from "../ems/surfaces.ts";
import { prepareTacticalWheels } from "../tactical/wheels.ts";
import { prepareUtilityAlloys } from "./utilityAlloyFinish.ts";
import { prepareS730Surfaces } from "../s730/surfaces.ts";
import { prepareValleySurfaces } from "./valleyAppearance.ts";
import { prepareLightbody } from "../lightbody/runtime.mjs";
import { pickupOptics } from "./pickupRoadOptics.ts";
import { fitStreetGrille } from "./streetGrille.ts";
import { miataFitId } from "../miataBase.ts";
import { isGrKit } from "./grSupraLamps.ts";
import { fitAdventureMirrors } from "./adventureMirrors.ts";
import { fitVehicleMirrors } from "./vehicleMirrors.ts";
import { cleanTouringIdentity } from "./touringIdentity.ts";
import { fitAdventureSurfaces } from "./adventureSurfaces.ts";
import { fitSupra98Surfaces } from "./supra98Surfaces.ts";
import { sportsOptic } from "./sportsOptics.ts";
import { fitTrxCab } from "./trxCab.ts";
import { fitTrxWindshield } from "./trxWindshield.ts";
import { fitServiceGlass } from "./serviceGlass.ts";
import { fitBusGlass } from "./busGlass.ts";
import { cleanPickupGrille } from "./pickupGrille.ts";
import { cleanPickupTailgate } from "./pickupTailgate.ts";
import { cleanRallyFinish } from "./rallyFinish.ts";
import { cleanModel3Wheels } from "./model3WheelMarks.ts";
import { cleanGranviaMarks } from "./granviaMarks.ts";
import { cleanFortunerMarks } from "./fortunerMarks.ts";
import { cleanRoadHubMarks } from "./roadHubMarks.ts";
import { cleanBadge, fleetBadgeRole } from "./fleetBadges.ts";
import { finishReflection, reflectionRole } from "./fleetReflections.ts";
import { civicHardware, civicPalomarSurface, fitPalomarExhaust, palomarCover, palomarMirrors } from "./civicPalomar.ts";
import { fitStockRoadDetails } from "./stockRoadDetails.ts";
import { usesMoldedLamps } from "./lampHardware.ts";
import { model3Optic, model3VisualId } from "./model3Optics.ts";
import { sierraGlazing } from "./sierraSurfaces.ts";
import { fitBajaPanels } from "./bajaPanels.ts";
import { torreyOptics } from "./torreyOptics.ts";
import { c8Optics, reviewOptic } from "./reviewOptics.ts";
import { fitModel3Glazing } from "./model3Glazing.ts";
import { editionSurface } from "./avenskyEditions.ts";
import { DEFAULT_WINDOW_TONE, WINDOW_TONES } from "../../game/preview/windowTones.ts";
import { Color, DoubleSide, FrontSide, MeshBasicMaterial, Material, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D } from "three";
import { applyFleetSurface, FLEET_SURFACES, sharedFleetRoughness } from "./fleetMaterialLibrary.ts";
import { sportProjectorLimit, sportProjectors } from "./reviewLamps.ts";
import { CLEAR_LAMP_OPACITY, archiveLens, clearLamp, frontCover, finishBareRim, finishWheel, missingWheelFinish } from "./fleetFinish.ts";
import { repairArchiveSupra } from "./assetMaterialRepairs.ts";
import { bajaGlazing, isCabinWindow, isSolidPanel } from "./normalizedSurfaces.ts";

const patrol = "stage-nissan-gt-r-black-edition";
const supra = "stage-supra-1998";
const protectedPart = /lamp|light|lens|reflector|marker|mirror|indicator|badge|logo|grill|decal|sticker|livery|stripe|numberplate|wiper|seal|gasket|frame|surround|glass[_ .-]?surr|(?:red|amber|ambar|blue|orange)[_ .-]?glass|glass[_ .-]?(?:red|amber|blue|orange)/i;
const pane = /wind[_ .-]?(?:screen|shield)|window|^glass(?:[. _-]?\d+)?$|^wigeon_glass$|(?:front|rear|side|door|roof|clear)[_ .-]?glass/i;
const solid = /paint|body|chassis|bonnet|hood|bumper|fender|carbon|tyre|tire|rubber|wheel|rim|alloy|(?:base|coloured|speculartintg)[_ .-]?material/i;

// Do not dim a shared Tacoma material globally. Bumper auxiliary lights,
// grille LEDs, trim and side markers share slots with the main headlights.
const trdInserts = new Map<string, [string, number, number]>([
  ["headlight_01", ["Light_White_E50.0_", 380, 1584]],
  ["headlight_03", ["Light_White_E05.0_", 336, 1080]],
  ["headlight_04", ["LightBulb_White_E100.0_", 244, 672]],
  ["headlight_11", ["Light_White_E50.0_", 650, 2520]],
  ["headlight_12", ["Light_White_E05.0_", 3984, 5976]],
  ["headlight_14", ["LightBulb_White_E100.0_", 2328, 5616]],
]);

function trdOptic(mesh: Mesh) {
  const source = mesh.material, part = mesh.parent?.name;
  if (!(source instanceof MeshStandardMaterial) || !part || source.map || source.alphaMap ||
      source.emissiveMap || source.vertexColors || source.alphaTest) return;
  const vertices = mesh.geometry.getAttribute("position")?.count, indices = mesh.geometry.index?.count;
  if (part === "headlight_17" && source.name === "Clear polycarbonate lamp cover" &&
      vertices === 1440 && indices === 7464 && source.transparent && !source.depthWrite) {
    const cover = source.clone();
    clearLamp(cover);
    return cover;
  }
  const insert = trdInserts.get(part);
  if (!insert || source.name !== insert[0] || vertices !== insert[1] || indices !== insert[2] ||
      source.emissive.getHex() !== 0xffffff || source.emissiveIntensity <= 0) return;
  // The import bakes in full white emission even for parked vehicles.
  // Keep the silver diodes visible. The fitted surface provides active light.
  const diode = source.clone();
  diode.emissiveIntensity = 0;
  diode.color.set("#82919f");
  diode.metalness = .52;
  diode.roughness = .24;
  return diode;
}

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

// The Miata's lamp covers and rear window all use RLA_miata_glass.
// One indexed mesh sandwiches the rear pane between the pop-up covers.
// Give its two optical sections one clear draw independent of owner tint.
function miataOptics(mesh: Mesh) {
  const source = mesh.geometry, glass = mesh.material;
  if (!(glass instanceof MeshStandardMaterial) || glass.name !== "RLA_miata_glass" ||
      !glass.userData.cabinWindow || !source.index || source.groups.length) return;
  const position = source.getAttribute("position"), index = source.index;
  if (position.count === 204 && index.count === 1092 || position.count === 91 && index.count === 312) {
    const lens = new MeshStandardMaterial({ name: "Miata stop lamp cover" });
    clearLamp(lens);
    mesh.material = lens;
    return () => lens.dispose();
  }
  if (position.count !== 8650 || index.count !== 49788) return;
  const middle = 23808, end = middle + 2172;
  for (let i = 0; i < index.count; i++) {
    const y = position.getY(index.getX(i));
    if (i >= middle && i < end ? !(y > .92 && y < 1.37) : !(y < -.06 && y > -.22)) return;
  }
  return separateLampGlass(mesh, glass, middle, end, "Miata pop-up lamp cover", true);
}

// The front lamp covers and the cabin share Smoke_Glass on both crew
// exports. Changing the driver's tint must never darken the projectors.
function crewGlazing(mesh: Mesh) {
  const source = mesh.geometry, glass = mesh.material;
  if (mesh.name !== "F150_Smoke_Glass" || !(glass instanceof MeshStandardMaterial) ||
      glass.name !== "Smoke_Glass" || !glass.userData.cabinWindow || source.groups.length ||
      source.index?.count !== 11238 || source.attributes.position?.count !== 3087) return;
  const middle = 468, end = 6318;
  for (let i = 0; i < source.index.count; i++) {
    const z = source.attributes.position.getZ(source.index.getX(i));
    if (i >= middle && i < end ? !(z > 2.46 && z < 2.78) : !(z > -1.05 && z < 1.66)) return;
  }
  return separateLampGlass(mesh, glass, middle, end, "Crew lamp cover", false);
}

// The rear quarter windows, windshields and clear signal/reverse panes
// are interleaved on the Palomar. Keep the owner's tint off the rear lamps.
function palomarGlazing(mesh: Mesh) {
  const source = mesh.geometry, glass = mesh.material, p = source.attributes.position;
  if (!(glass instanceof MeshStandardMaterial) || glass.name !== "m:MAT_Glass_013" ||
      !glass.userData.cabinWindow || source.groups.length || p?.count !== 426 ||
      source.index?.count !== 1452 || source.drawRange.start || source.drawRange.count < 1452) return;
  const windows: number[] = [], lamps: number[] = [];
  for (let i = 0; i < source.index.count; i++) {
    const v = source.index.getX(i), y = p.getY(v);
    const lamp = i < 138 || (i >= 450 && i < 600) || (i >= 990 && i < 1122);
    if (lamp ? !(y > -2.06 && y < -1.89) : !(y > -1.69 && y < 1.15)) return;
    (lamp ? lamps : windows).push(v);
  }
  return groupLampGlass(mesh, glass, windows, lamps, "Palomar rear lamp cover", false);
}

function separateLampGlass(mesh: Mesh, glass: MeshStandardMaterial, middle: number, end: number,
    name: string, windowInMiddle: boolean) {
  const order = Array.from(mesh.geometry.index!.array as ArrayLike<number>);
  const range = order.splice(middle, end - middle);
  return groupLampGlass(mesh, glass, order, range, name, windowInMiddle);
}

function groupLampGlass(mesh: Mesh, glass: MeshStandardMaterial, order: number[], range: number[],
    name: string, windowInMiddle: boolean) {
  const source = mesh.geometry, copy = source.clone();
  copy.setIndex(order.concat(range));
  copy.addGroup(0, order.length, 0);
  copy.addGroup(order.length, range.length, 1);
  const lens = new MeshStandardMaterial({ name });
  clearLamp(lens);
  lens.userData.opticalCover = true;
  mesh.geometry = copy;
  mesh.material = windowInMiddle ? [lens, glass] : [glass, lens];
  return () => {
    if (mesh.geometry === copy) mesh.geometry = source;
    copy.dispose();
    lens.dispose();
  };
}

// The 1985 and Pandem exports blend the seats and dashboard. Drawing them after
// the combined windshield/quarter-window mesh erases the tint as the camera
// orbits. Keep the cabin atlas cutouts in the depth-writing pass.
const truenoTrim = /^AE86:MI_Cabin(?:_A|_Leather_[A-D]|_Cloth_A|_Suede_A)?1$/;
const truenoSolids = new Set(["AE86:MI_Dashboard1", "AE86:MI_Exhaust1"]);

// Both have separately wound inner and outer faces on every pane. Only the
// 1985 combines both faces of a door in one draw. Pandem splits them, with
// different inner geometry on the two sides.
const fixedGlass = [[153, 636], [242, 1164], [499, 2418], [336, 1386]] as const;
const truenoShells = new Map<number, number>([...fixedGlass, [270, 1044]]);
const pandemShells = new Map<number, number>([...fixedGlass, [188, 348], [192, 348], [178, 696]]);

// A loaded trial owns its hierarchy, but in the world its materials may
// still belong to the GLTF cache. Clone only the affected material slots.
export function prepareTrialSurfaces(id: string, ...roots: Object3D[]) {
  const restore = prepareTrialFinishes(id,...roots);
  const releaseRubber = roots.length ? applyStockRubber(roots[0],id,...roots.slice(1)) : undefined;
  return () => { releaseRubber?.(); restore?.(); };
}

function prepareTrialFinishes(id: string, ...roots: Object3D[]) {
  if (id === vitoAmbulance || id === shvanAmbulance) return prepareAmbulanceSurfaces(id, ...roots);
  if (id === "review-tactical-44") {
    const restore = prepareValleySurfaces(roots[0], true);
    const wheels = prepareTacticalWheels(...roots);
    return () => { wheels?.(); restore(); };
  }
  if (id === "review-s730-2016") return prepareS730Surfaces(...roots);
  if (id === "review-valley-32") return prepareValleySurfaces(roots[0]);
  if (id === "review-lightbody-85") return prepareLightbody(roots[0], roots.slice(1), WINDOW_TONES[DEFAULT_WINDOW_TONE]);
  id = model3VisualId(id, roots[0]);
  const releaseTrim: Array<() => void> = [];
  for (const root of roots) {
    const grille = fitStreetGrille(id,root);
    if (grille) releaseTrim.push(grille);
  }
  if (id === "review-wrx-sti-spec-c") for (const root of roots) {
    const restore = cleanRallyFinish(id, root);
    if (restore) releaseTrim.push(restore);
  }
  const normalized = id.startsWith("review-");
  const baja = id === "review-tacoma-baja" && roots.some(root => root.getObjectByName("TT27_Sprung"));
  const singleCab = id === "review-tacoma-single-cab" || id === "review-tacoma-baja-sprint" || id === "review-strand-rescue-08";
  const tacoma = id === "review-tacoma-trd-pro-2024" || baja || singleCab;
  // Inspect the original export before the lamp or paint passes replace
  // materials. Driving scenes keep the moving hubs in a separate group.
  if (tacoma) for (const root of roots) {
    const grille = cleanPickupGrille(id, root);
    const gate = cleanPickupTailgate(root, id);
    if (grille) releaseTrim.push(grille);
    if (gate) releaseTrim.push(gate);
  }
  const pickup = pickupOptics(id);
  const molded = usesMoldedLamps(id);
  const trueno = id === "review-trueno-ae86-1985";
  const shells = trueno ? truenoShells : id === "review-trueno-ae86-pandem-v1" ? pandemShells : undefined;
  const owned = new Map<Material, Map<string, MeshStandardMaterial | MeshBasicMaterial>>();
  const saved = new Map<Mesh, Mesh["material"]>();
  for (const root of roots) root.traverse(mesh => {
    if (!(mesh instanceof Mesh) || saved.has(mesh)) return;
    // Keep the authored optics and their maps. The moving road lamps own
    // brightness, and the clear covers must not hide the emitting faces.
    if (pickup && mesh.material instanceof MeshStandardMaterial) {
      const source = mesh.material;
      const cover = pickup.covers.test(source.name);
      const emitter = pickup.emitters.test(source.name);
      if (cover || emitter) {
        let variants = owned.get(source);
        if (!variants) { variants = new Map(); owned.set(source, variants); }
        const material = variants.get("optics") ?? source.clone();
        if (cover || source.transparent) material.depthWrite = false;
        if (emitter && material instanceof MeshStandardMaterial) material.emissiveIntensity = 0;
        variants.set("optics",material);
        saved.set(mesh,source);
        mesh.material = material;
        return;
      }
    }
    const badge = fleetBadgeRole(id, mesh);
    if (badge && mesh.material instanceof MeshStandardMaterial) {
      const source = mesh.material;
      let variants = owned.get(source);
      if (!variants) { variants = new Map(); owned.set(source, variants); }
      const clean = variants.get(badge) ?? cleanBadge(source, badge);
      variants.set(badge, clean);
      saved.set(mesh, source);
      mesh.material = clean;
      return;
    }
    if ((id === supra || isGrKit(id) || miataFitId(id) === "review-miata-mx5-mx5") && !Array.isArray(mesh.material)) {
      const optic = sportsOptic(id, mesh, mesh.material);
      if (optic) {
        saved.set(mesh, mesh.material);
        mesh.material = optic;
        releaseTrim.push(() => optic.dispose());
        return;
      }
    }
    const electric = model3Optic(id, mesh);
    if (electric) {
      saved.set(mesh, mesh.material);
      mesh.material = electric;
      releaseTrim.push(() => electric.dispose());
      return;
    }
    if (tacoma || molded || id === "review-wrangler-adventure-rubicon" ||
        id === "review-granvia-hybrid" || trueno) {
      const optic = tacoma ? trdOptic(mesh) : reviewOptic(id, mesh);
      if (optic) {
        saved.set(mesh, mesh.material);
        mesh.material = optic;
        // Render the Marisma's outside clear shell after the red and
        // reverse panes and before the powered overlay (order 2). Camera
        // distance sorting alone swaps these nested translucent surfaces.
        if (id === "review-civic-ek9-spoon" && optic.name === "glass_lights" && optic.userData.opticalCover) {
          const order = mesh.renderOrder;
          mesh.renderOrder = 1;
          releaseTrim.push(() => { mesh.renderOrder = order; });
        }
        releaseTrim.push(() => optic.dispose());
        return;
      }
    }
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
    if (id === "review-civic-ek9-spoon" || id === "review-bmw-m3-e46-gtr-2005") {
      const trim = id === "review-civic-ek9-spoon" ? civicHardware(mesh) : palomarCover(mesh) ?? palomarMirrors(mesh);
      if (trim) {
        saved.set(mesh, mesh.material);
        mesh.material = trim;
        releaseTrim.push(() => trim.dispose());
        return;
      }
    }
    if (id === "review-bmw-m3-e46-gtr-2005") {
      const restore = fitPalomarExhaust(mesh);
      if (restore) releaseTrim.push(restore);
    }
    if (miataFitId(id) === "review-miata-mx5-mx5") {
      const restore = fitMiataExhaust(mesh);
      if (restore) {
        releaseTrim.push(restore);
        return;
      }
    }
    const multiple = Array.isArray(mesh.material);
    const repair = (source: Material) => {
      if (!(source instanceof MeshStandardMaterial) && !(source instanceof MeshBasicMaterial)) return source;
      // Upper deck safety cables share the carrier's paint atlas. Soften
      // the near-mirror highlights without changing the cable alpha mask.
      if (id === "stage-heavy-truck-02" && !multiple && mesh.name === "BigTruck01_BigTruck02Cutout_0" &&
          source instanceof MeshStandardMaterial && source.name === "BigTruck02Cutout" &&
          source.map && !source.transparent && source.alphaTest > 0 && source.roughness < .1 &&
          mesh.geometry.attributes.position?.count === 48 && mesh.geometry.index?.count === 72 &&
          Math.abs(mesh.geometry.attributes.position.getX(0) - 112.45049) < .001 &&
          Math.abs(mesh.geometry.attributes.position.getY(18) - 548.2204) < .001 &&
          Math.abs(mesh.geometry.attributes.position.getZ(47) - 253.01152) < .001) {
        const cables = source.clone();
        applyFleetSurface(cables, "body-satin", true);
        releaseTrim.push(() => cables.dispose());
        return cables;
      }
      // This atlas bakes white emissive spots into the projectors, tail
      // reflectors and high stop. Let the measured lamp pass drive them.
      if (id === patrol && !multiple && mesh.name === "Ultimatelod6" &&
          source instanceof MeshStandardMaterial && source.name === "light" && source.emissiveMap &&
          mesh.geometry.attributes.position?.count === 7016 && mesh.geometry.index?.count === 21330) {
        const insert = source.clone();
        insert.emissiveIntensity = 0;
        insert.roughness = .27;
        insert.transparent = false;
        insert.depthWrite = true;
        owned.set(source, new Map([["patrol-insert", insert]]));
        return insert;
      }
      // The violet donor core is visible through the MX-5 lower intake.
      // Keep the textured fans, grille and black surround separate.
      if (!multiple && miataFitId(id) === "review-miata-mx5-mx5" && source instanceof MeshStandardMaterial &&
          source.name === "RLA_Mat_Aluminium_v1.0" && mesh.name === "RLA_miata_radiator_RLA_Mat_Aluminium_v10_0" &&
          mesh.geometry.attributes.position?.count === 3355 && mesh.geometry.index?.count === 10386) {
        const core = source.clone();
        applyFleetSurface(core, "rim-alloy");
        core.vertexColors = false;
        core.roughnessMap = sharedFleetRoughness("brushed-alloy");
        releaseTrim.push(() => core.dispose());
        return core;
      }
      // Mission 500 has four dedicated racing slicks. Only their color map
      // carries the yellow sidewall print. The steel wheel uses another draw.
      if (!multiple && id === "review-camry-stock-car-nascar-2015" &&
          source instanceof MeshStandardMaterial && source.name === "camry:Vehicle_Exterior_mm_tyre1" &&
          source.userData.avenlab?.id === "material_8" && source.map && !source.alphaMap &&
          mesh.geometry.attributes.position?.count === 546 && mesh.geometry.index?.count === 2496) {
        const cached = owned.get(source)?.get("slick");
        if (cached) return cached;
        const rubber = source.clone();
        rubber.map = null;
        finishWheel(rubber, "rubber");
        rubber.roughnessMap = sharedFleetRoughness("rubber-micrograin");
        if (rubber instanceof MeshPhysicalMaterial) rubber.specularColor.set(0xffffff);
        owned.set(source, new Map([["slick", rubber]]));
        return rubber;
      }
      if (normalized) {
        const cached = owned.get(source)?.get("edition");
        if (cached) return cached;
        const edition = civicPalomarSurface(id, source, editionSurface(id, source));
        if (edition) {
          owned.set(source, new Map([["edition", edition]]));
          return edition;
        }
      }
      const reflection = reflectionRole(id, source);
      if (reflection && source instanceof MeshStandardMaterial) {
        let variants = owned.get(source);
        if (!variants) { variants = new Map(); owned.set(source, variants); }
        const existing = variants.get(reflection);
        if (existing) return existing;
        const copy = source.clone();
        finishReflection(copy, reflection);
        variants.set(reflection, copy);
        return copy;
      }
      // In these exports the normal slot contains a grayscale relief image.
      // Read its height gradient instead of interpreting gray as a direction.
      if (!multiple && (id === "review-wrx-sti-sti" || id === "review-granvia-hybrid") &&
          source instanceof MeshStandardMaterial && source.normalMap && !source.bumpMap) {
        const vertices = mesh.geometry.attributes.position?.count, indices = mesh.geometry.index?.count;
        const sti = id === "review-wrx-sti-sti";
        const tire = sti
          ? source.name === "Tire Rubber" && /^Tire(?:00[1-3])?$/.test(mesh.name) && vertices === 115603 && indices === 550350
          : source.name === "tire" && /^luntaiazz(?:00[1-3])?$/.test(mesh.name) && vertices === 550 && indices === 2496;
        const reflector = !sti && source.name === "red_reflector" && mesh.name === "BODY_94" && vertices === 44 && indices === 120;
        const size = sti ? 1600 : 1024;
        const image = source.normalMap.image as { width?: number; height?: number } | null;
        if ((tire || reflector) && image?.width === size && image.height === size) {
          let variants = owned.get(source);
          if (!variants) { variants = new Map(); owned.set(source, variants); }
          const cached = variants.get("height");
          if (cached) return cached;
          const copy = source.clone();
          copy.bumpMap = source.normalMap;
          copy.normalMap = null;
          copy.bumpScale = tire ? .0007 : .00025;
          if (tire && !sti) {
            // The van's pale, metallic sidewall should read as rubber.
            // Retain the texture and the measured tread relief.
            finishWheel(copy, "rubber");
            copy.color.set(0x484e54);
            if (copy instanceof MeshPhysicalMaterial) copy.specularColor.set(0xffffff);
          }
          variants.set("height", copy);
          return copy;
        }
      }
      // A multi-material shell can share a name with its window or badge.
      const part = multiple ? "" : mesh.name;
      const glazing = (baja || singleCab) && !multiple ? bajaGlazing(mesh, source.name) : undefined;
      // The dry van cab exports its windshield and door panes as a plain
      // white opaque draw. Leave the textured tractor and trailer alone.
      const dryVanGlass = id === "stage-heavy-truck-01" && !multiple &&
        mesh.name === "BigTruck0101Main_BigTruck0101Alpha_0" && source.name === "BigTruck0101Alpha" &&
        !source.map && !source.alphaMap && !source.vertexColors && !source.transparent &&
        mesh.geometry.getAttribute("position")?.count === 92 && mesh.geometry.index?.count === 348;
      // Match only the dedicated glazing draws. Their atlas is shared with
      // the painted metal, but their names bypass the general window rules.
      const workGlass = !multiple && source.transparent && !!source.map && (
        id === "stage-van" && mesh.name === "Van01_Van01Glass_0" && source.name === "Van01Glass" &&
          mesh.geometry.attributes.position?.count === 149 && mesh.geometry.index?.count === 465 ||
        id === "stage-medium-truck" && mesh.name === "MediumTruck01_MediumTruck01Glass_0" &&
          source.name === "MediumTruck01Glass" && mesh.geometry.attributes.position?.count === 115 &&
          mesh.geometry.index?.count === 408);
      const tint = dryVanGlass || workGlass || glazing !== "roof" && isCabinWindow(id, source.name)
        ? WINDOW_TONES[DEFAULT_WINDOW_TONE].opacity : undefined;
      const lens = tint === undefined && (frontCover(id, source, mesh.name, !multiple) ||
        id === supra && archiveLens(source.name, part));
      const reflector=id===supra && source.name==="Toyota_Supra_Light_2";
      const cabin = !!shells && truenoTrim.test(source.name);
      const shell = glazing === "paired" || shells && source.name === "AE86:MI_Glass1" && !!mesh.geometry.index &&
        shells.get(mesh.geometry.getAttribute("position")?.count) === mesh.geometry.index.count;
      const panel = glazing === "roof" || normalized && (isSolidPanel(source.name) || cabin || (shells && truenoSolids.has(source.name))) &&
        (source.transparent || source.opacity < 1 || !source.depthWrite || !!source.alphaMap ||
          (source instanceof MeshPhysicalMaterial && source.transmission > 0));
      if (!panel && tint === undefined && !lens && !reflector && (protectedPart.test(source.name) || protectedPart.test(part) || source.alphaTest > 0)) return source;
      const alloy=normalized && source instanceof MeshStandardMaterial && !source.map && !source.vertexColors &&
        !source.normalMap && !source.roughnessMap && !source.metalnessMap && /^(rim|alloy)([_. -]?(face|mat|metal|material))?([_.-]\d+)?$/i.test(source.name);
      // The packed tread exports a white shading map. Keep it and the
      // matching normal detail on both the parked draw and rolling slices.
      const patrolTread = id === patrol && part === "Ultimatelod8" && source.name === "tire" &&
        source instanceof MeshStandardMaterial && source.map && source.normalMap && !source.vertexColors &&
        mesh.geometry.attributes.position?.count === 3360 &&
        (mesh.geometry.index?.count === 14400 || mesh.geometry.index?.count === 3600);
      const wheel = patrolTread ? "rubber" : tint === undefined ? missingWheelFinish(source,part) : undefined;
      if(!wheel && !panel && tint === undefined && id!==patrol && source instanceof MeshBasicMaterial)return source;
      const window = tint !== undefined || (!normalized && (pane.test(source.name) || (!solid.test(source.name) && pane.test(part))));
      // Patrol exports also use generic texture names and unlit interior
      // slots. Keep the alpha-tested cutouts and marked overlays above.
      const body = panel || id === patrol && !window && !/shadow|smoke|glow|transparent|screen|mesh_grate/i.test(source.name+" "+part) &&
        (source.transparent || source.opacity < 1 || !source.depthWrite || source.alphaMap ||
          (source instanceof MeshPhysicalMaterial && source.transmission > 0));
      if (!alloy && !lens && !wheel && !window && !body && id !== supra) return source;
      const role = wheel ?? (lens ? "lens" : shell ? "pairedWindow" : window ? "window" : body ? "solid" : "archive");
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
        material.alphaTest = cabin && material.map ? .5 : 0;
        material.alphaMap = null;
        if (material instanceof MeshPhysicalMaterial) material.transmission = 0;
        if (glazing === "roof") material.userData.opaqueRoof = true;
        if (panel || tint !== undefined) material.side = DoubleSide;
        if (tint !== undefined) {
          material.map = null;
          material.vertexColors = false;
          material.color.set(WINDOW_TONES[DEFAULT_WINDOW_TONE].color);
        }
        if (window) {
          material.userData.cabinWindow = true;
          material.color.set(WINDOW_TONES[DEFAULT_WINDOW_TONE].color);
          material.side = shell ? FrontSide : DoubleSide;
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
    const releaseGlazing = id === "review-sierra-2500-hd-double-cab" ? sierraGlazing(mesh) :
      id === "review-f150-raptor-crew" ? crewGlazing(mesh) :
      id === "review-bmw-m3-e46-gtr-2005" ? palomarGlazing(mesh) :
      id === "stage-city-bus" ? fitBusGlass(mesh) :
      id === "review-w09-trx-recovery" ? fitTrxWindshield(mesh) :
      id === "review-corvette-stingray-harlows" ? torreyOptics(mesh) :
      miataFitId(id) === "review-miata-mx5-mx5" ? miataOptics(mesh) :
      id === "review-corvette-stingray-c8-2019" ? c8Optics(mesh) : fitModel3Glazing(id, mesh);
    if (releaseGlazing) {
      saved.set(mesh, original);
      releaseTrim.push(releaseGlazing);
    }
  });
  for (const root of roots) {
    const restore = fitServiceGlass(id, root);
    if (restore) releaseTrim.push(restore);
  }
  if (id === "review-w09-trx-recovery") for (const root of roots) {
    const restore = fitTrxCab(root);
    if (restore) releaseTrim.push(restore);
  }
  if (baja) for (const root of roots) {
    const restore = fitBajaPanels(root);
    if (restore) releaseTrim.push(restore);
  }
  // Attach hub finishes to the prepared opaque materials, including wheels
  // that were detached into the rolling hierarchy. Undo these changes first.
  const hubFinishes = roots.map(root =>
    cleanRoadHubMarks(id, root) ?? cleanModel3Wheels(id, root) ??
    cleanGranviaMarks(id, root) ?? cleanFortunerMarks(id, root));
  // Insets borrow the prepared paint and glass. Detach them before
  // returning the rest of the meshes to their original materials.
  const details = roots.map(root => fitStockRoadDetails(id, root));
  const releaseSupra = id === supra ? fitSupra98Surfaces(...roots) : undefined;
  const adventure = roots.map(root => fitAdventureSurfaces(id, root));
  const identity = roots.map(root => cleanTouringIdentity(id, root));
  const mirrors = roots.map(root => fitVehicleMirrors(root, id));
  const external = roots.map(root => fitAdventureMirrors(id, root));
  const releaseAlloys = prepareUtilityAlloys(id, ...roots);
  const releaseMiata = roots[0] && miataFitId(id) === "review-miata-mx5-mx5" ? prepareMiataWheels(roots[0]) : undefined;
  return () => {
    releaseMiata?.();
    releaseAlloys?.();
    for (const restore of external) restore?.();
    for (const restore of mirrors) restore?.();
    for (const restore of identity) restore?.();
    for (const restore of adventure) restore?.();
    releaseSupra?.();
    for (const restore of details) restore?.();
    for (const restore of hubFinishes) restore?.();
    for (const [mesh, material] of saved) mesh.material = material;
    for (const variants of owned.values()) for (const material of variants.values()) material.dispose();
    for (const restore of releaseTrim.splice(0)) restore();
    saved.clear();
    owned.clear();
  };
}
