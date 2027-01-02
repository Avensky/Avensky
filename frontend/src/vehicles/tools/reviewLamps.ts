import { addFordRearLamps } from "./fordRearLamps.ts";
import { isEmsVan } from "../emergency/emergencyLenses.ts";
import { measureEmsLamps, hasEmsBeacons } from "../ems/optics.ts";
import { tacticalId, usesTacomaCab } from "../stagingTestVehicles.ts";
import { measureTacticalLamps } from "../tactical/optics.ts";
import { measureS730Lamps, s730BeamMounts } from "../s730/optics.ts";
import { measureValleyLamps, valleyId } from "../valley/optics.ts";
import { camryFront, camryRear } from "./camryLamps.ts";
import { model3LampGroup } from "./model3Lamps.ts";
import { wrxRearLamps } from "./wrxRearLamps.ts";
import { equippedWrangler, wranglerLamps } from "./wranglerLamps.ts";
import { measureSolanaLamps } from "./solanaLamps.ts";
import { measurePalomarLamps } from "./palomarLamps.ts";
import { hasPickupOptics, measurePickupOptics } from "./pickupRoadOptics.ts";
import { miataFitId } from "../miataBase.ts";
import { streetPickup } from "../cosmetics/streetParts.ts";
import { isGr86, measureGr86Lamps } from "./gr86Lamps.ts";
import { grPane, isGrKit, measureGrKit } from "./grSupraLamps.ts";
import { hasStockProjectors, measureStockProjectors } from "./stockRoadDetails.ts";
import { usesMoldedLamps } from "./lampHardware.ts";
import { model3VisualId } from "./model3Optics.ts";
import { torreyProjectors } from "./torreyOptics.ts";
import { Box3, BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D } from "three";

// Match individual GLTF primitives in the normalized scene, before paint,
// body-origin compensation or world placement. A material alone can also
// name the fog lamps, reverse lights, auxiliary pods or an entire cluster.
type Part = [slot: string, vertices: number, indices: number, role: 1 | 4 | 5 | 6 | 11,
  left: number, right: number, bottom: number, top: number, back: number, front: number];

// Projector centers in the same tire-floor frame as the measured overlays.
// Keep these separate from the baked fleet profiles to avoid double lenses.
export const reviewBeamMounts = new Map<string, number[][]>([
  // The low beams sit behind the front covers and outside the high pair.
  ["review-bmw-m3-e46-gtr-2005", [[-.577, .596, 1.944], [.577, .596, 1.944]]],
  ["stage-nissan-gt-r-black-edition", [[-.739, .725, 1.921], [.739, .725, 1.921]]],
  // The centre projector, 10 mm ahead of the exterior lens at its axis.
  ["review-supra-jza80-bomex", [[-.532, .603, 2.036], [.532, .603, 2.036]]],
  ["review-supra-jza80-versus", [[-.534, .608, 2.049], [.534, .608, 2.049]]],
  ["review-s730-2016", s730BeamMounts],
  ["review-vito-ambulance", [[-.650,.769,2.553],[.650,.769,2.553]]],
  ["review-shvan-92", [[-.663,.961,2.476],[.663,.961,2.476]]],
  ["stage-supra-1998", [[-.430, .463, 1.711], [.444, .463, 1.711]]],
  // The Model 3 projectors sit behind the outer cover at z=1.985 m.
  ["review-model-3-standard-source", [[-.586, .649, 1.995], [.587, .649, 1.995]]],
  ["review-model-3-realistic-graphics", [[-.586, .649, 1.995], [.587, .649, 1.995]]],
  // Place both beams 10 mm ahead of the XV70 outer covers, along the projector axes.
  ["review-camry-xv70-hybrid", [[-.734, .721, 2.070], [.736, .721, 2.071]]],
  ["review-fortuner-sigma4", [[-.715, 1.026, 1.967], [.715, 1.026, 1.967]]],
]);

export const sportProjectorLimit = .64;
const sportCover: Part = ["Outer_glass", 5586, 0, 1, -.918, .918, .856, 1.075, 1.557, 1.710];

// Both Model 3 exports share the same projector and brake strip geometry.
// The standard car uses one atlas for many unrelated parts.
function model3Lights(atlas = ""): Part[] {
  return [
    [atlas || "right_front_light", 170, 879, 1, -.676, -.497, .614, .683, 1.832, 1.917],
    [atlas || "left_front_light", 167, 858, 1, .497, .677, .614, .683, 1.832, 1.917],
    [atlas || "breaklight_l", 302, 1632, 4, -.740, .740, .869, .878, -2.284, -2.225],
    [atlas || "breaklight_l", 413, 2436, 5, -.337, .337, 1.119, 1.131, -2.096, -2.020],
  ];
}

const miataLeft: Part = ["RLA_miata_brakelight", 622, 1644, 4, .333, .663, .531, .678, -1.881, -1.690];
const miataRight: Part = ["RLA_miata_brakelight", 622, 1644, 4, -.670, -.340, .531, .678, -1.881, -1.690];

// The inner edges of the A80 rear clusters reach 136 mm from centre.
const a80Rear: Part = ["wigeon_glass", 348, 1722, 4, -.518, .532, .579, .665, -1.697, -1.592];
const truenoBrakes: Part = ["AE86:MI_Light1", 726, 2820, 4, -.722, .722, .648, .778, -2.100, -1.959];
const torreyCover: Part = ["Light_glass", 1923, 6858, 1, -.93508, .86687, .58210, .86340, -2.18045, 2.15343];
const wrxStop: Part = ["Brake Light Glass", 352, 528, 5, -.09150, .09772, 1.25370, 1.29533, -1.71291, -1.70801];
const sigmaFront: Part = ["TOYOTA_FORTUNER_EX_TAILLIGHTBULB_MAT", 1918, 10254, 1, -.771, .771, .550, 1.114, -2.196, 1.977];
const c8Brakes: Part = ["Brake Lights", 108, 294, 4, -.802, .802, .742, .871, -2.164, -1.933];
const patrolFront: Part = ["light", 7016, 21330, 1, -.916, .916, .384, 1.139, -2.300, 2.179];
const patrolRear: Part = ["red_glass", 887, 2700, 4, -.881, .881, .745, 1.139, -2.222, -1.919];
const fordTail: Part = ["Tail", 5469, 19341, 4, -.92862, .94117, .50626, 1.22530, -2.49552, 1.71612];

const parts = new Map<string, Part[]>([
  ["stage-nissan-gt-r-black-edition", [patrolFront, patrolRear]],
  // The A80's cabin, both lamp covers and plate bulbs use the same grey
  // slot. Only these two measured covers span the fixed light clusters.
  ["stage-supra-1998", [
    ["wigeon_glass", 282, 1446, 1, -.565, .579, .419, .534, 1.546, 1.788],
    a80Rear,
    ["frontstpd1j.0", 26, 78, 5, -.113, .127, .729, .745, -1.653, -1.639],
  ]],
  ["review-camry-xv70-hybrid", [
    ["OP_Glass", 868, 3564, 1, -.770, .773, .684, .758, 1.995, 2.018],
    ["Light_Emiss", 156, 444, 4, -.821, .823, .799, .924, -2.366, -1.941],
    ["Checker_Emiss", 249, 564, 4, -.723, .725, .816, .838, -2.360, -2.281],
    // The trunk has two overlapping copies of its emitter. Use the red cover once.
    ["Red_glass", 2012, 6942, 4, -.627, .629, .798, .932, -2.425, -2.328],
  ]],
  ["review-fortuner-sigma4", [
    sigmaFront,
    ["Glow", 530, 852, 4, -.684, .684, 1.139, 1.224, -2.352, -2.227],
    ["Glow", 341, 1302, 4, -.854, .855, 1.108, 1.231, -2.236, -1.893],
    ["Decal_Emiss", 477, 2310, 5, -.125, .125, 1.662, 1.684, -2.201, -2.158],
  ]],
  ["review-trueno-ae86-1985", [truenoBrakes]],
  ["review-corvette-stingray-harlows", [torreyCover]],
  ["review-corvette-stingray-c8-2019", [
    ["Headlights", 246, 1164, 1, -.744, .744, .602, .645, 1.851, 1.885],
    c8Brakes,
  ]],
  ["review-wrangler-adventure-rubicon", [
    ["t_light_d", 120, 480, 1, .3916, .5722, .9307, 1.1113, 1.851, 1.8673],
    ["t_light_d", 120, 480, 1, -.5722, -.3916, .9307, 1.1113, 1.851, 1.8673],
    ["t_light_d.001", 86, 258, 4, .6644, .825, .9162, 1.0981, -2.2527, -2.244],
    ["t_light_d.001", 85, 255, 4, -.825, -.6644, .9162, 1.0981, -2.2527, -2.244],
  ]],
  ["review-wrx-sti-sti", [
    ["Light Bulb", 140, 576, 1, -.7533, .7603, .7279, .7822, 2.0404, 2.0438],
    ["Bright Lights.001", 812, 3072, 4, -.6712, .6813, .9614, 1.0973, -2.2257, -2.1454],
    wrxStop,
  ]],
  ["review-granvia-hybrid", [
    ["Light_Mat", 601, 1128, 1, -.8184, .8184, .9204, .9703, 2.0306, 2.0451],
    ["Light_Mat", 445, 840, 1, -.7162, .7162, .9026, .9488, 2.0852, 2.0984],
    ["Red_Metal", 1178, 4866, 4, -.8882, .8882, .971, 1.1195, -2.5567, -2.1746],
    ["Red_Metal", 1109, 3372, 4, -.7368, .7368, 1.0318, 1.1084, -2.6431, -2.5406],
  ]],
  ["review-model-3-realistic-graphics", model3Lights()],
  ["review-model-3-standard-source", model3Lights("AL_MATERIAL_00001")],
  ["review-miata-mx5-mx5", [
    ["RLA_miata_halo_L", 6144, 6144, 1, -.574, .566, .603, .747, 1.632, 1.642],
    miataLeft, miataRight,
    ["RLA_miata_brakelight", 72, 72, 5, -.079, .072, .703, .733, -1.888, -1.883],
  ]],
  // Main front polycarbonate shell and rear red cells only. The grille,
  // fog lamps, reverse strip, roof stop and side markers have separate draws.
  ["review-tacoma-trd-pro-2024", [
    ["Clear polycarbonate lamp cover", 1440, 7464, 1, -.875, .877, .964, 1.173, 1.958, 2.355],
    ["Plastic_Red_R0.15_SphericalNormalMap", 874, 3144, 4, -.833, .835, .911, 1.240, -2.694, -2.529],
  ]],
  // The single cab moves the TRD nose and bed. Its roof stop stays
  // independent of the white cargo lamps and the optional patrol bar.
  ["review-tacoma-single-cab", [
    ["Clear polycarbonate lamp cover", 1440, 7464, 1, -.87468, .87673, .96285, 1.17112, 2.11628, 2.51351],
    ["Plastic_Red_R0.15_SphericalNormalMap", 874, 3144, 4, -.83252, .83457, .90931, 1.23905, -2.53540, -2.37081],
    ["Plastic_Red_R0.15_SphericalNormalMap", 438, 1680, 5, -.15919, .16155, 1.73289, 1.77330, -.25948, -.22756],
    // Amber outer lenses and the clear reverse strips between the red cells.
    ["Plastic_Orange_R0.15_InvertedCylinderNormal", 142, 444, 6, -.86375, .86580, 1.05643, 1.11433, 2.17501, 2.31145],
    ["Clear polycarbonate lamp cover", 176, 552, 11, -.80191, .80396, 1.05568, 1.07236, -2.53031, -2.49839],
  ]],
  ["review-cars3-ford-f-150-raptor", [
    ["Projectors", 238, 666, 1, -.83036, .81886, .86295, 1.16891, 2.18768, 2.37127],
    fordTail,
  ]],
  // The TT27 retains the TRD lamp assemblies on a raised, shifted body.
  ["review-tacoma-baja", [
    ["Clear polycarbonate lamp cover", 1440, 7464, 1, -.88416, .88670, 1.22884, 1.43711, 2.11628, 2.51351],
    ["Plastic_Red_R0.15_SphericalNormalMap", 874, 3144, 4, -.83252, .83457, 1.17530, 1.50503, -2.53540, -2.37081],
  ]],
  // The E46 rotates its lamps. Use actual vertex extrema, since rotating the
  // accessor box projects empty corners beyond the three millimetre guard.
  ["review-bmw-m3-e46-m2-motoring", [
    ["b:M_LightGlassNormal_OuterClear_Low1", 311, 1125, 1, .321, .773, .520, .647, 1.747, 2.018],
    ["b:M_LightGlassNormal_OuterClear_Low1", 310, 1125, 1, -.773, -.321, .520, .647, 1.747, 2.018],
    ["b:M_LightGlass_Red_Low1", 74, 249, 4, .476, .741, .597, .723, -2.261, -2.057],
    ["b:M_LightGlass_Red_Low1", 74, 249, 4, -.741, -.476, .597, .723, -2.261, -2.057],
  ]],
  // The rear cover spans several chambers with different functions.
  ["review-wrx-sti-spec-c", [
    ["mat_9", 46, 192, 1, .410, .742, .564, .746, 1.733, 2.052],
    ["mat_9", 46, 192, 1, -.734, -.402, .564, .746, 1.733, 2.052],
  ]],
  ["review-civic-ek9-spoon", [
    ["reflector_main", 832, 4098, 1, -.640, .640, .513, .649, 1.774, 1.916],
    ["chrome_red_tails", 6368, 36096, 4, -.778, .778, .704, .810, -1.856, -1.707],
  ]],
  ["review-wrangler-rubicon-4xe-2024", [
    ["projector_lamp", 1320, 0, 1, -.511, .511, .976, 1.024, 1.895, 1.911],
    ["red_ridges_tex", 1176, 0, 4, -.814, .814, .951, 1.137, -2.215, -2.197],
  ]],
  ["review-wrangler-sport-s-1941-2025", [
    sportCover,
    ["Red_Glass", 1332, 0, 4, -.816, .815, .925, 1.062, -1.929, -1.814],
  ]],
]);

function matchesDraw([name, vertices, indices]: Part, slot: string, g: BufferGeometry) {
  return slot === name && g.getAttribute("position")?.count === vertices && (g.index?.count ?? 0) === indices;
}

// The three Tacoma cabs share optics in the original export frame. Once
// the hubs separate, the Sprint moves 81 mm aft and the others move 15 mm.
// Both the overlay and the projector origins must follow that shift once.
export function usesCabLampFrame(id: string) {
  return streetPickup(id) || usesTacomaCab(id);
}

function lampParts(id: string) {
  return parts.get(usesTacomaCab(id) ? "review-tacoma-single-cab" : miataFitId(id));
}

// Reuse the exact dedicated draw signatures for the unlit hardware. A
// shared glass, chrome or atlas name alone cannot identify a light.
export function reviewLampRole(id: string, mesh: Mesh, slot: string) {
  return lampParts(id)?.find(part => matchesDraw(part, slot, mesh.geometry))?.[3];
}

function matches({ min, max }: Box3, [left, right, bottom, top, back, front]: number[]) {
  return Math.max(Math.abs(min.x - left), Math.abs(max.x - right),
    Math.abs(min.y - bottom), Math.abs(max.y - top),
    Math.abs(min.z - back), Math.abs(max.z - front)) < .003;
}

// The Sport S shares one unindexed primitive between two round headlights
// and two fender indicators. A 12 cm gap separates the pairs. Check every
// triangle, both pairs' mirrored extents and their welded vertex counts.
export function sportProjectors(geometry: BufferGeometry, matrix: Matrix4) {
  const position = geometry.getAttribute("position"), point = new Vector3();
  if (geometry.index || position?.itemSize !== 3 || position.count !== sportCover[1]) return;
  const groups = Array.from({ length: 4 }, () => ({
    bounds: new Box3(), vertices: new Set<string>(), count: 0,
  }));
  const selected: number[] = [];
  let group = 0;
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(matrix);
    const slot = (point.x < 0 ? 1 : 0) + (Math.abs(point.x) > sportProjectorLimit ? 2 : 0);
    if (i % 3 !== 0 && slot !== group) return;
    group = slot;
    point.x = Math.abs(point.x);
    groups[slot].bounds.expandByPoint(point);
    groups[slot].vertices.add(point.x + "," + point.y + "," + point.z);
    groups[slot].count++;
    if (slot < 2) selected.push(i);
  }
  for (const [i, { bounds, vertices, count }] of groups.entries()) {
    if (i < 2) {
      if (count !== 512 * 3 || vertices.size !== 273 ||
          !matches(bounds, [.382, .579, .878, 1.075, 1.602, 1.652])) return;
    } else if (count !== 419 * 3 || vertices.size !== 230 ||
        !matches(bounds, [.705, .918, .856, .920, 1.557, 1.710])) return;
  }
  return selected;
}

// The rally car has a shared outer lens. Power only the combination
// pods below the reverse chambers, and only with the measured pair fitted.
const rallyStops: Part[] = [
  ["mat_3", 94, 276, 4, .622, .730, .672, .791, -2.037, -1.963],
  ["mat_3", 94, 276, 4, -.722, -.614, .672, .791, -2.037, -1.963],
];

function lampPlan(id: string, root: Object3D) {
  if (id === equippedWrangler) return [];
  // The original Baja still loads when the optional truck is unavailable.
  if (id === "review-tacoma-baja" && !root.getObjectByName("TT27_Sprung")) return;
  const plan = lampParts(model3VisualId(id, root));
  if (plan && id === "review-wrx-sti-spec-c" && root.getObjectByName("x0_light_combi_pod_bl") &&
      root.getObjectByName("x0_light_combi_pod_br")) return [...plan, ...rallyStops];
  return plan;
}

// The STI's four high bulbs protrude up to 3.22 mm from their cover.
// Reuse only the 64 rear-facing cap triangles instead of the 8,192 bulb
// triangles. Skip this optional signal if its layout changes.
function wrxCap(mesh: Mesh, transform: Matrix4) {
  const p = mesh.geometry.getAttribute("position"), index = mesh.geometry.index!;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const ids: number[] = [];
  for (let i = 192; i < 384; i += 3) {
    const x = index.getX(i), y = index.getX(i+1), z = index.getX(i+2);
    a.fromBufferAttribute(p, x).applyMatrix4(transform);
    b.fromBufferAttribute(p, y).applyMatrix4(transform);
    c.fromBufferAttribute(p, z).applyMatrix4(transform);
    if (!((b.x-a.x)*(c.y-a.y) - (c.x-a.x)*(b.y-a.y) < -1e-6)) return;
    ids.push(x, y, z);
  }
  return ids;
}

// Select the projector faces in the shared lamp atlas and the four outer
// red rings on the GT-R. Omit side markers, clear centers and the duplicate
// inner glass. List the spoiler strip first so it can be brake-only.
function patrolFaces(mesh: Mesh, matrix: Matrix4, front: boolean) {
  const { attributes: { position, uv }, index } = mesh.geometry;
  if (!index || !uv || uv.count !== position.count) return;
  const point = new Vector3();
  const chamber = (i: number) => {
    const { x, y, z } = point.fromBufferAttribute(position, i).applyMatrix4(matrix);
    const side = Math.abs(x);
    if (front) return z > 1.91 && z < 1.931 && side > .699 && side < .778 && y > .686 && y < .764 &&
      uv.getX(i) > .26 && uv.getX(i) < .39 && uv.getY(i) < .127 ? 1 : 0;
    if (side < .188 && y > 1.11 && z < -2.16) return 5;
    return side > .402 && side < .782 && y > .79 && y < .976 && z < -2.035 ? 4 : 0;
  };
  const strip: number[] = [], primary: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i+1), c = index.getX(i+2);
    const role = chamber(a);
    if (chamber(b) !== role || chamber(c) !== role) return;
    if (role) (role === 5 ? strip : primary).push(a, b, c);
  }
  if (primary.length !== (front ? 1392 : 2304) || strip.length !== (front ? 0 : 156)) return;
  return strip.concat(primary);
}

// Despite its name the Sigma 4 bulb primitive contains six islands. Only the
// forward pair are projectors. The other four sit behind the rear clusters.
function sigmaProjectors(mesh: Mesh, matrix: Matrix4) {
  const { attributes: { position }, index } = mesh.geometry;
  if (!index) return;
  const point = new Vector3(), bounds = new Box3();
  const side = new Int8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(matrix);
    if (point.z < 1.9 || point.y < .95) continue;
    side[i] = point.x < 0 ? -1 : 1;
    point.x = Math.abs(point.x);
    bounds.expandByPoint(point);
  }
  if (!matches(bounds, [.681, .749, .994, 1.059, 1.957, 1.977])) return;
  const selected: number[] = [];
  let negative = 0;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i+1), c = index.getX(i+2);
    if (side[a] !== side[b] || side[a] !== side[c]) return;
    if (side[a] < 0) negative++;
    if (side[a]) selected.push(a, b, c);
  }
  if (negative === 811 && selected.length === 4854) return selected;
}

// The Ford's Tail material also covers front hardware, cabin trim and
// reflectors. Use one outside face of each upper and lower red chamber.
function fordStopCells(mesh: Mesh, matrix: Matrix4) {
  const {attributes:{position},index} = mesh.geometry;
  if (!index) return;
  const point = new Vector3(), box = new Box3();
  const faces: number[] = [];
  for (const [start,end,left,right,bottom,top,back,front] of [
    [0,144,.8576,.9321,1.0369,1.1670,-2.4822,-2.3902],
    [744,888,-.9178,-.8429,1.0369,1.1670,-2.4862,-2.3946],
    [1536,1602,.8878,.9395,.9254,1.0077,-2.4692,-2.3930],
    [1602,1668,-.9242,-.8721,.9229,1.0072,-2.4744,-2.3968],
  ]) {
    box.makeEmpty();
    for (let i=start; i<end; i++) {
      const vertex=index.getX(i);
      box.expandByPoint(point.fromBufferAttribute(position,vertex).applyMatrix4(matrix));
      faces.push(vertex);
    }
    if (!matches(box,[left,right,bottom,top,back,front])) return;
  }
  return faces;
}

// A shared turn or reverse primitive must have two complete, separate
// halves. Reject a broken circuit without taking the main lamps with it.
function validSignalPair(g: BufferGeometry, matrix: Matrix4) {
  const {index, attributes:{position}} = g;
  if (!index || g.groups.length) return false;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  let balance = 0, sides = 0;
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position,index.getX(i)).applyMatrix4(matrix);
    b.fromBufferAttribute(position,index.getX(i+1)).applyMatrix4(matrix);
    c.fromBufferAttribute(position,index.getX(i+2)).applyMatrix4(matrix);
    if (!(a.x*b.x > 0 && a.x*c.x > 0)) return false;
    if (Math.min(Math.abs(a.x), Math.abs(b.x), Math.abs(c.x)) < .2) return false;
    balance += Math.sign(a.x);
    const area = (b.x-a.x)*(c.y-a.y) - (c.x-a.x)*(b.y-a.y);
    if (Math.abs(area) > 1e-10) sides |= a.x < 0 ? 1 : 2;
  }
  return balance === 0 && sides === 3;
}

/** Owns only the overlay. The GLTF scene, materials and geometry stay shared. */
export function measureReviewLamps(id: string, root: Object3D) {
  if (id === "review-bmw-m3-e46-gtr-2005") return measurePalomarLamps(root);
  if (isEmsVan(id)) return measureEmsLamps(id,root);
  if (id === "review-s730-2016") return measureS730Lamps(root);
  if (id === tacticalId) return measureTacticalLamps(root);
  if (id === valleyId) return measureValleyLamps(root);
  if (hasPickupOptics(id)) return measurePickupOptics(id, root);
  if (isGr86(id)) return measureGr86Lamps(id, root);
  if (isGrKit(id)) return measureGrKit(id, root);
  if (id === "review-supra-jza80-bomex" || id === "review-supra-jza80-versus") return measureSolanaLamps(id, root);
  if (hasStockProjectors(id)) return measureStockProjectors(id, root);
  const plan = lampPlan(id, root);
  if (!plan) return;
  root.updateWorldMatrix(true, true);
  // Workshop axles shift the whole pickup from its authored sockets.
  // Measure the stock shell once, then follow the live chassis translation.
  const frame = usesCabLampFrame(id) ? root : root.parent;
  const local = frame ? frame.matrixWorld.clone().invert() : new Matrix4();
  const found = new Map<Part, Mesh[]>();
  const matrix = new Matrix4(), box = new Box3(), point = new Vector3();
  root.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh) || mesh instanceof SkinnedMesh || mesh instanceof InstancedMesh ||
        Array.isArray(mesh.material) || !mesh.material.visible) return;
    const { geometry, material } = mesh, position = geometry.getAttribute("position");
    if (!position || position.itemSize !== 3 || geometry.drawRange.start !== 0 ||
        geometry.drawRange.count < (geometry.index?.count ?? position.count)) return;
    const candidates = plan.filter(part => matchesDraw(part, material.name, geometry));
    if (!candidates.length) return;
    matrix.multiplyMatrices(local, mesh.matrixWorld);
    box.makeEmpty();
    for (let i = 0; i < position.count; i++) {
      box.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(matrix));
    }
    for (const part of candidates) {
      const [, , , , ...bounds] = part;
      if (!matches(box, bounds)) continue;
      if (!found.has(part)) found.set(part, []);
      found.get(part)!.push(mesh);
    }
  });
  const missing = (part: Part) => found.get(part)?.length !== 1;
  if (plan.some(part => part[3] < 5 && !rallyStops.includes(part) && missing(part))) return;
  const skipRallyStops = id === "review-wrx-sti-spec-c" && rallyStops.some(missing);

  const xyz: number[] = [], roles: number[] = [], indices: number[] = [];
  const miataReverse: number[] = [];
  const sedanTail = camryRear(id, root, local);
  const wrangler = wranglerLamps(id, root, local);
  if (id === equippedWrangler && !wrangler) return;
  let headlights = 0, brakes = sedanTail?.brakes ?? 0;
  let turns = false, reverse = false;
  for (const part of plan) {
    if (sedanTail && part[3] !== 1) continue;
    // Keep the 4xe's recessed projector fit as a fallback for changed covers.
    if (wrangler?.headlights && part[3] === 1) continue;
    // A missing auxiliary circuit must never disable the primary lamps.
    if ((part[3] >= 5 && missing(part)) || (skipRallyStops && rallyStops.includes(part))) continue;
    const mesh = found.get(part)![0], role = part[3];
    const position = mesh.geometry.getAttribute("position");
    matrix.multiplyMatrices(local, mesh.matrixWorld);
    if ((role === 6 || role === 11) && !validSignalPair(mesh.geometry, matrix)) continue;
    const patrol = part === patrolFront || part === patrolRear;
    const selected = patrol ? patrolFaces(mesh, matrix, part === patrolFront) :
      part === fordTail ? fordStopCells(mesh, matrix) :
      part === sigmaFront ? sigmaProjectors(mesh, matrix) :
      part === sportCover ? sportProjectors(mesh.geometry, matrix) :
      part === torreyCover ? torreyProjectors(mesh.geometry) :
      part === wrxStop ? wrxCap(mesh, matrix) : undefined;
    if (part === wrxStop && !selected) continue;
    if ((patrol || part === fordTail || part === sigmaFront || part === sportCover || part === torreyCover) && !selected) return;
    // A selection already lists vertex IDs in triangle order.
    const index = selected ? null : mesh.geometry.index;
    // Weld coincident vertices only within one primitive. In particular,
    // both Jeeps supply unindexed triangles, including the paired lamps.
    const welded = new Map<string, number>(), remap: number[] = [];
    for (let i = 0; i < (selected?.length ?? position.count); i++) {
      const { x, y, z } = point.fromBufferAttribute(position, selected?.[i] ?? i).applyMatrix4(matrix);
      if (part === torreyCover && !(x > (i < 444 ? .626 : -.782) && x < (i < 444 ? .714 : -.694) &&
          y > .629 && y < .682 && z > 1.853 && z < 1.894)) return;
      const high = (part === c8Brakes && i < 24) || (part === patrolRear && i < 156);
      if (!Number.isFinite(x + y + z) || (role !== 5 && !patrol && (high ?
          Math.abs(x) > .283 || y < .847 || y > .874 || z > -2.122 : Math.abs(x) < (part === a80Rear ? .135 : .2)))) return;
      const key = x + "," + y + "," + z;
      if (!welded.has(key)) {
        welded.set(key, roles.length);
        xyz.push(x, y, part === wrxStop ? z - .004 : z);
        roles.push(high ? 5 : role === 6 && x < 0 ? 7 : role);
      }
      remap.push(welded.get(key)!);
    }
    const annulus = part === miataLeft || part === miataRight;
    // Only the clear center fan is a reversing lamp. The next 52 faces
    // bevel into the red ring and the outer amber chamber starts at 324.
    if (annulus && index) {
      box.makeEmpty();
      const fan: number[] = [];
      for (let n = 0; n < 26; n++) {
        const i = 90 + 3 * n, next = 43 + (n + 1) % 26;
        if (index.getX(i) !== 42 || index.getX(i + 1) !== 43 + n || index.getX(i + 2) !== next) break;
        const rim = remap[43 + n];
        box.expandByPoint(point.fromArray(xyz, rim * 3));
        fan.push(remap[42], rim, remap[next]);
      }
      if (fan.length === 78 && box.containsPoint(point.fromArray(xyz, remap[42] * 3)) && matches(box, part === miataLeft
        ? [.369, .435, .573, .640, -1.876, -1.857]
        : [-.442, -.376, .573, .640, -1.876, -1.857])) miataReverse.push(...fan);
    }
    // The Trueno atlas holds trim, turn, red and reverse sections in order.
    const trueno = part === truenoBrakes;
    const count = index?.count ?? remap.length;
    let used = 0;
    let sides = 0;
    for (let i = 0; i < count; i += 3) {
      if (annulus || trueno) {
        if (!index) return;
        const isRed = (v: number) => trueno ? v >= 374 && v < 654 : v >= 182 && v <= 311;
        const red = isRed(index.getX(i));
        if (isRed(index.getX(i + 1)) !== red || isRed(index.getX(i + 2)) !== red ||
            red !== (trueno ? i >= 1308 && i < 2532 : i >= 594 && i < 1062)) return;
        if (annulus && i >= 324 && i < 594) {
          for (let j = i; j < i + 3; j++) {
            const v = index.getX(j);
            if (v < 121 || v > 181) return;
            const vertex = remap[v];
            if (Math.abs(xyz[vertex * 3]) < .52) return;
            roles[vertex] = part === miataLeft ? 6 : 7;
            indices.push(vertex);
          }
        }
        if (!red) continue;
      }
      const a = remap[index?.getX(i) ?? i], b = remap[index?.getX(i + 1) ?? i + 1];
      const c = remap[index?.getX(i + 2) ?? i + 2];
      if (a === undefined || b === undefined || c === undefined) return;
      const x = xyz[a * 3], y = xyz[a * 3 + 1];
      if (role === 5) {
        indices.push(a, b, c);
        used++;
        continue;
      }
      // Keep the isolated high stops off when just the running lights are on.
      if (part === c8Brakes || part === patrolRear) {
        const high = i < (part === patrolRear ? 156 : 66);
        if ((roles[a] === 5) !== high || (roles[b] === 5) !== high || (roles[c] === 5) !== high) return;
        if (high) {
          indices.push(a, b, c);
          used++;
          continue;
        }
      }
      if (x * xyz[b * 3] < 0 || x * xyz[c * 3] < 0) return;
      const area = (xyz[b * 3] - x) * (xyz[c * 3 + 1] - y) - (xyz[c * 3] - x) * (xyz[b * 3 + 1] - y);
      if (Math.abs(area) > 1e-10) sides |= x < 0 ? 1 : 2;
      indices.push(a, b, c);
      used++;
    }
    if ((annulus && used !== 156) || (trueno && used !== 408) ||
        (part === torreyCover && used !== 296)) return;
    if (role === 5 ? used !== (part === wrxStop ? 64 : part[2] / 3) :
        sides !== ((part[4] < 0 ? 1 : 0) | (part[5] > 0 ? 2 : 0))) return;
    if (role === 1) headlights += used;
    else if (role === 6) turns = true;
    else if (role === 11) reverse = true;
    else brakes += used;
  }
  const geometry = new BufferGeometry();
  if (reverse) geometry.userData.reverseLamps = true;
  if (usesTacomaCab(id)) geometry.userData.tacomaSignalsComplete = turns && reverse;
  // Require both fans and reject any weld into the primary circuits.
  if (miataReverse.length === 2 * 78) {
    const clear = new Set(miataReverse);
    if (clear.size === 2 * 27 && !indices.some(v => clear.has(v))) {
      for (const v of clear) roles[v] = 11;
      indices.push(...miataReverse);
      geometry.userData.reverseLamps = true;
    }
  }
  if (plan.includes(fordTail)) {
    const extra = addFordRearLamps(root, local, found.get(fordTail)![0], false, xyz, roles, indices);
    brakes += extra.brakes;
    geometry.userData.reverseLamps = extra.backup;
    geometry.userData.fordRearComplete = extra.complete;
  }
  const electric = id === "review-model-3-standard-source" || id === "review-model-3-realistic-graphics";
  const rear = electric ? model3LampGroup(id, root, local, "rear") : sedanTail ?? wrxRearLamps(id, root, local);
  const front = electric ? model3LampGroup(id, root, local, "front") : camryFront(id, root, local);
  if (electric && rear) {
    // With the red guides fitted, the narrow outer stops serve only the brake.
    for (let i = 0; i < roles.length; i++) if (roles[i] === 4) roles[i] = 5;
  }
  if (wrangler) {
    headlights += wrangler.headlights;
    brakes += wrangler.brakes;
    if (wrangler.backup) geometry.userData.reverseLamps = true;
  }
  for (const group of [front, rear, wrangler]) {
    if (!group) continue;
    const start = roles.length;
    for (const face of group.faces) indices.push(start + face);
    xyz.push(...group.xyz);
    roles.push(...group.roles);
  }
  if (rear) geometry.userData.reverseLamps = true;
  if (electric && (front || rear)) geometry.userData.model3Lamps = true;
  if (id === "review-camry-xv70-hybrid" && (front || rear)) geometry.userData.camryLamps = true;
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(xyz), 3));
  geometry.setAttribute("lensRole", new BufferAttribute(new Uint8Array(roles), 1));
  geometry.setIndex(indices);
  if (usesMoldedLamps(id)) geometry.userData.moldedLenses = true;
  return { geometry, headlights, brakes };
}

export function hasLampPlan(id: string, root: Object3D) {
  // Keep generic paired-lamp fitting available for earlier GR exports. If
  // even one released pane matches, require the complete measured set.
  if (isGr86(id)) return true;
  if (isGrKit(id)) {
    let recognized = false;
    root.traverseVisible(node => {
      if (!recognized && node instanceof Mesh && grPane(id, node)) recognized = true;
    });
    return recognized;
  }
  return isEmsVan(id) || id === "review-s730-2016" || id === tacticalId || id === valleyId || id === "review-bmw-m3-e46-gtr-2005" || hasPickupOptics(id) || hasStockProjectors(id) || !!lampPlan(id,root);
}

// Return only aggregate counts to the signed-in staging comparison.
export function auditReviewLamps(id: string, root: Object3D) {
  if (!hasLampPlan(id,root)) return null;
  const measured = measureReviewLamps(id, root);
  if (!measured) return { ok: false, headlights: 0, brakes: 0 };
  const { geometry, headlights, brakes } = measured;
  // Preserve the ordinary road lamps on a partially damaged rig, while
  // making an incomplete transport roof visible in the fleet audit.
  const ok = isEmsVan(id) ? hasEmsBeacons(root,id) :
    geometry.userData.tacomaSignalsComplete !== false && geometry.userData.fordRearComplete !== false &&
    (id !== tacticalId || geometry.userData.tacticalRoof === true);
  geometry.dispose();
  return { ok, headlights, brakes };
}
