import { Mesh, MeshStandardMaterial, type Object3D } from "three";
import { applyFleetSurface } from "./fleetMaterialLibrary.ts";

// Measured primitives from the private road, traffic and truck manifests.
// A material can also serve the grille, instruments or lamps. Match a whole
// draw by vehicle, slot and topology, never remove every "decal" on a model.
type Mark = [material: string, vertices: number, indices: number, node?: string];
const gr86Caliper: Mark = ["GT86_1:Toyota_GR86TNR1_2023_CallipersCalliperBadgeA_Material1", 4, 6];
const xeno: Mark[] = [
  gr86Caliper, ["BBC_Badges", 546, 1320],
  ["GT86_1:Toyota_GR86TNR1_2023BadgeB_Material1", 784, 3060],
];
const overlays = new Map<string, Mark[]>([
  ["review-w09-trx-recovery", [["RAM_1500TRX_2021BadgeA_Material", 1382, 5313]]],
  ["stage-semi-truck-white-trailer", [["TR2x_027_logo", 181, 990]]],
  ["stage-nissan-gt-r-black-edition", [["Badges", 72, 126]]],
  ["stage-supra-1998", [["Toyota_Supra_Badge", 9, 24], ["Toyota_Supra_Badge", 23, 69]]],
  ["review-wrx-sti-sti", [
    // Raised lettering on four wheel centers, both fenders and the rear.
    // The grille rod also uses Logo. Keep it and the carbon badge bases.
    ["Logo", 1967, 8616], ["Logo", 1747, 8616], ["Logo", 1737, 8616],
    ["Logo.002", 130, 354, "Right_Side__Logo001"],
    ["Reflective Metal.001", 2099, 9006, "Right_Side__Logo001"],
  ]],
  ["review-wrangler-rubicon-4xe-2024", [
    ["Badge_texture", 420, 0], ["badge_Blk", 4740, 0],
    ["badge_Blue | tinted", 3672, 0], ["rubicon_logo", 588, 0],
  ]],
  ["review-wrangler-sport-s-1941-2025", [
    ["badge_logo", 210, 0], ["badge_Alpha", 12, 0], ["jeep_badge", 7164, 0],
  ]],
  ["review-wrangler-unlimited-rubicon-2013", [["trans_Badges", 20, 48]]],
  ["review-granvia-hybrid", [["ELogo", 46, 132, "BODY_43"]]],
  ["review-fortuner-sigma4", [
    ["Metal_R", 1113, 3918, "TOYOTA_FORTUNER_IN_FL_DOOR_LOGO_MESH"],
    ["Metal_R", 1109, 3912, "TOYOTA_FORTUNER_IN_FR_DOOR_LOGO_MESH"],
    ["Chrome", 3236, 9348, "TOYOTA_FORTUNER_NEO_DRIVE_LOGO_MESH"],
    ["Plastic_S", 147, 426, "TOYOTA_FORTUNER_NEO_DRIVE_LOGO_MESH"],
    ["In_Decals", 4, 6, "TOYOTA_FORTUNER_IN_DASH_LOGO_DECAL_MESH"],
    ["In_Decals", 4, 6, "TOYOTA_IN_DASH_LOGO_MESH"],
  ]],
  ["review-bmw-m3-e46-m2-motoring", [
    ["b:M_Badge_Max1", 23, 54], ["b:M_Badge_Max1", 4, 6], ["b:M_Badge_Max1", 64, 96],
    ["b:M_Badge_Max1", 42, 60], ["b:M_Badge_Max1", 168, 252], ["b:M_Badge_Max1", 6, 6],
    ["b:M_Badge_Max1", 20, 48],
  ]],
  ["review-corvette-grand-sport-1962", [
    ["Vehicle Exterior_mm_badges", 608, 1395], ["Vehicle Exterior_mm_badges", 192, 594],
  ]],
  ["review-corvette-stingray-c8-2019", [
    ["Badges", 283, 753], ["Badges", 479, 1887], ["Badges", 177, 429], ["Interior Badge", 20, 54],
  ]],
  ["review-gr86-zn8-pandem-v1", [gr86Caliper, ["PANDEM:Toyota_GR86TNR3_2023BadgeD_Material1", 327, 1374]]],
  ["review-gr86-zn8-xeno-rz", [...xeno, ["GT86_1:Toyota_GR86TNR1_2023Wing1a_Badge_Material2", 112, 216]]],
  ["review-gr86-zn8-xeno-wide", [...xeno, ["GT86_1:Toyota_GR86TNR1_2023Wing1b_Badge_Material1", 88, 132]]],
  ["review-gr-supra-a91-cf", [
    ["Supra:Toyota_GRSupraV2TNR0_2021_CallipersCalliperBadgeA_21c634c", 4, 6],
    ["Supra:Toyota_GRSupraV2TNR0_2021BadgeA_Material1", 837, 2667],
    ["Supra:Toyota_GRSupraV2TNR0_2021Wing0a_Badge_Material1", 631, 2835],
  ]],
  ["review-supra-jza80-varis", [
    ["varis_B:Toyota_SupraMK4TNR6_1994BadgeG_Material1", 358, 540],
    ["S:Toyota_SupraMKIVVaris_1994_CallipersCalliperBadgeA_Material1", 4, 6],
  ]],
  ["review-kawasaki-ninja-zx-6r", [
    // The instrument face and warning labels share the same cutout texture.
    ["Decal", 10, 24, "Front_Side_Panel001"], ["Decal", 10, 24, "Front_Side_Panel002"],
    ["Decal", 5, 9, "Front_Side_Panel003"], ["Decal", 5, 9, "Front_Side_Panel004"],
    ["Decal", 14, 45, "Tank001"], ["Decal", 14, 45, "Tank002"],
    ["Decal", 8, 18, "Under_Panel001"], ["Decal", 8, 18, "Under_Panel002"],
  ]],
  ["review-miata-mx5-mx5", [["RLA_miata_mazdaspeed_badge", 18, 48]]],
]);

// These inserts close their recesses. Keep the solid geometry and replace
// both printed artwork and embossed texture channels with plain dark trim.
const inserts = new Map<string, Mark[]>([
  ["review-wrx-sti-sti", [
    ["Emblem", 1385, 6912, "Front_Logo"], ["Emblem", 1334, 7104, "Rear_Logo"],
  ]],
  ["review-miata-mx5-mx5", [
    ["RLA_miata_mazdaspeed_badge", 216, 216], ["RLA_miata_mazdaspeed_badge", 41, 120],
  ]],
  ["review-wrangler-rubicon-4xe-2024", [["badge", 720, 0], ["badge", 180, 0]]],
  ["review-wrangler-sport-s-1941-2025", [["badge", 2160, 0], ["badge", 540, 0], ["badge", 126, 0]]],
]);

export function fleetBadgeRole(id: string, mesh: Mesh) {
  const marks = overlays.get(id), caps = inserts.get(id);
  if ((!marks && !caps) || !(mesh.material instanceof MeshStandardMaterial) ||
      mesh.geometry.groups.length || mesh.material.emissiveMap || mesh.material.userData.opticalInsert) return;
  const material = mesh.material;
  const vertices = mesh.geometry.getAttribute("position")?.count, indices = mesh.geometry.index?.count ?? 0;
  const matches = ([name, v, i, node]: Mark) => material.name === name && vertices === v && indices === i &&
    (!node || mesh.name === node || mesh.parent?.name === node);
  if (marks?.some(matches)) return "badgeOverlay";
  if (caps?.some(matches)) return "badgeInsert";
}

export function cleanBadge(source: MeshStandardMaterial, role: NonNullable<ReturnType<typeof fleetBadgeRole>>) {
  if (role === "badgeOverlay") {
    const copy = source.clone();
    copy.visible = false;
    return copy;
  }
  const insert = new MeshStandardMaterial({ name: source.name, side: source.side, visible: source.visible });
  applyFleetSurface(insert, "rim-painted");
  return insert;
}

// RAM09_Livery's white draw has 31 AVENSKY strokes followed by 70 stripe
// quads per side. Leave the gold RECOVERY lettering and stripe in place.
export function cleanTrxDoors(root: Object3D) {
  const doors = root.getObjectByName("RAM09_Livery");
  if (!doors || doors.children.length !== 2) return;
  const [mesh, service] = doors.children;
  if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial) ||
      mesh.material.name !== "R09 | Ceramic white" || mesh.material.map || mesh.material.emissiveMap ||
      !(service instanceof Mesh) || !(service.material instanceof MeshStandardMaterial) ||
      service.material.name !== "R09 | Safety gold" || service.geometry.index?.count !== 1356 ||
      service.geometry.getAttribute("position")?.count !== 904) return;
  const geometry = mesh.geometry, p = geometry.getAttribute("position"), index = geometry.index;
  const letters = 31 * 6, side = letters + 70 * 6;
  if (geometry.groups.length || geometry.hasAttribute("uv") || p?.itemSize !== 3 ||
      p.count !== 808 || index?.count !== side * 2) return;
  const stripes: number[] = [];
  for (let i = 0; i < index.count; i++) {
    const vertex = index.getX(i), stripe = i % side >= letters;
    const x = p.getX(vertex) * (i < side ? 1 : -1), y = p.getY(vertex), z = p.getZ(vertex);
    // Reject drift anywhere in a triangle, including the other door.
    if (!(x > .98 && x < 1.02 && (stripe
      ? y > .771 && y < .8 && z > -.212 && z < .744
      : y > .974 && y < 1.1 && z > .19 && z < .982))) return;
    if (stripe) stripes.push(vertex);
  }
  const clean = geometry.clone().setIndex(stripes);
  mesh.geometry = clean;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (mesh.geometry === clean) mesh.geometry = geometry;
    clean.dispose();
  };
}
