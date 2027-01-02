import { a91Id } from "../grSupraInstalled.ts";
import { cleanRoadHubMarks } from "./roadHubMarks.ts";
import { repairBadgeSockets } from "./badgeRepairs.ts";
import { removeMiniMarks } from "./miniCoreMarks.ts";
import { removeFortunerMarks } from "./fortunerCoreMarks.ts";
import { removeLandCruiserMarks } from "./landCruiserMarks.ts";
import { removeSierraMarks } from "./sierraCoreMarks.ts";
import { removeCx30Marks } from "./cx30Marks.ts";
import { finishSkyline } from "./skylineMarks.ts";
import { fleetBadgeRole } from "./fleetBadges.ts";
import { removeCamaroEmblem } from "./camaroEmblem.ts";
import { Mesh, MeshStandardMaterial, type Object3D } from "three";
import { applyFleetSurface, sharedFleetRoughness } from "./fleetMaterialLibrary.ts";

// Signatures from the full road releases. Never remove a parent, shared atlas,
// mount, or an unmatched revision just because its name contains a brand.
type Draw = [slot: string, vertices: number, indices: number, node?: RegExp];
const overlays: Record<string, Draw[]> = {
  ae86: [["Trueno.002", 353, 501, /^Plane012_6$/]],
  brz: [["material_43", 6, 6, /^Mesh13[24]__9_0$/]],
  supra: [
    ["t:Toyota_GRSupraTNR6_2020BadgeG_Material1", 118, 342],
    ["t:Toyota_GRSupraTNR0_2020_CallipersCalliperBadgeA_Material1", 4, 6],
  ],
  skyline34: [
    ["rNissan_SkylineGTRR34F2_1999BadgeA_Material1", 93, 135],
    ["rNissan_SkylineGTRR34F2_1999CalliperBadgeA_Material1", 4, 6],
  ],
  camaro: [
    ["misc.001", 138, 228, /^CHEVY_EMBLEM$/],
    ["badges.001", 4, 6, /^REARBUMPER_badges$/],
  ],
  sierra: [["AT4X_Logo", 64, 264], ["Sierra_Logo", 52, 192], ["Sierra_Logo", 8, 12]],
  timecar: [["Time:BTTF_TimeMachine1_1985BadgeA_Material1", 39, 57]],
};

const hubs: Record<string, Draw[]> = {
  brz: [["M_2022_Subaru_Impreza_WRX_logo", 254, 1344]],
  mini: [["Hub_Badge", 180, 180]],
};

export function roadMark(model: string, mesh: Mesh) {
  const source = mesh.material;
  if (!(source instanceof MeshStandardMaterial) || mesh.geometry.groups.length ||
      mesh.children.length || source.emissiveMap || source.userData.opticalInsert) return;
  const vertices = mesh.geometry.attributes.position?.count, indices = mesh.geometry.index?.count;
  const matches = ([name, v, i, node]: Draw) => source.name === name && vertices === v && indices === i &&
    (!node || node.test(mesh.name));
  if (overlays[model]?.some(matches)) return "overlay";
  if (model === a91Id && fleetBadgeRole(model, mesh) === "badgeOverlay") return "overlay";
  if (model === "supra-1998" && fleetBadgeRole("stage-supra-1998", mesh) === "badgeOverlay") return "overlay";
  if (hubs[model]?.some(matches)) return "hub";
  // The export shares wheel normals with the embossed tire lettering.
  // A rear outer sidewall also uses the brake slot. Never change the disc.
  if (model === "skyline34" && (
    /^TireRubber_rNissan_SkylineGTRR34F2_1999_Wheel1A_3D_3DWheel1A_Material1\.00[345]$/.test(source.name) ||
    (source.name === "brack" && vertices === 112 && indices === 408))) return "rubber";
}

const fittedTrim = new Map<string, (mesh: Mesh) => (() => void) | undefined>([
  [a91Id, mesh => repairBadgeSockets(a91Id, mesh)],
  ["supra", mesh => repairBadgeSockets("supra", mesh)],
  ["camaro", removeCamaroEmblem], ["cx30", removeCx30Marks], ["fortuner", removeFortunerMarks],
  ["landcruiser", removeLandCruiserMarks], ["mini", removeMiniMarks], ["sierra", removeSierraMarks], ["skyline34", finishSkyline],
]);

export function cleanRoadMarks(root: Object3D, model: string, wheels: readonly (Object3D | null)[] = []) {
  const fitTrim = fittedTrim.get(model);
  if (!fitTrim && model !== "supra-1998" && !Object.hasOwn(overlays, model) && !Object.hasOwn(hubs, model)) return;
  const restore: (() => void)[] = [];
  const replacements = new Map<string, MeshStandardMaterial>();
  const visit = (mesh: Object3D) => {
    if (!(mesh instanceof Mesh) || !mesh.visible) return;
    const release = fitTrim?.(mesh);
    if (release) restore.push(release);
    const role = roadMark(model, mesh);
    if (!role) return;
    if (role === "overlay") {
      mesh.visible = false;
      restore.push(() => { mesh.visible = true; });
      return;
    }
    const source = mesh.material;
    // Garage wheel fitting uses the original slot names to find each axle.
    const slot = source.name;
    let plain = replacements.get(slot);
    if (!plain) {
      const rubber = role === "rubber";
      plain = new MeshStandardMaterial({ name: slot, side: source.side });
      applyFleetSurface(plain, rubber ? "tire-rubber" : "rim-painted");
      plain.roughnessMap = sharedFleetRoughness(rubber ? "rubber-micrograin" : "brushed-alloy");
      replacements.set(slot, plain);
    }
    mesh.material = plain;
    restore.push(() => { if (mesh.material === plain) mesh.material = source; });
  };
  const caps = cleanRoadHubMarks(model, root);
  root.traverse(visit);
  for (const wheel of wheels) wheel?.traverse(visit);
  return () => {
    for (const undo of restore) undo();
    caps?.();
    for (const material of replacements.values()) material.dispose();
  };
}
