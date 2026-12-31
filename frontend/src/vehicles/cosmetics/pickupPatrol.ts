import type { TrialStyle } from "./trialFinish.ts";

export const patrolSlots = ["graphics", "lightbar", "guard"] as const;
export type PickupPatrol = Readonly<Record<typeof patrolSlots[number], boolean>>;
export const fullPatrol: PickupPatrol = { graphics:true, lightbar:true, guard:true };

export const f450PatrolId = "review-f450-platinum";
export const trxPatrolId = "review-cars3-2021-ram-1500-trx";

export const coloradoPatrolId = "review-colorado-z71";
export const centennialPatrolId = "review-silverado-centennial";
export const crewPatrolId = "review-f150-raptor-crew";

type PatrolPackage = { unit:string; label:string; paint:TrialStyle; stock?:string };
const packages = new Map<string,PatrolPackage>([
  [coloradoPatrolId, { unit:"71", label:"Canyon 71", stock:"#d46d3d", paint:{ color:"#ede3ca", finish:"Satin" } }],
  [centennialPatrolId, { unit:"18", label:"Summit 18", stock:"#6087a6", paint:{ color:"#eff3ee", finish:"Gloss" } }],
  [crewPatrolId, { unit:"62", label:"Ridge 62", stock:"#567c7f", paint:{ color:"#d4e0d8", finish:"Metallic" } }],
  [f450PatrolId, { unit:"45", label:"Sierra 45", paint:{ color:"#e5dabc", finish:"Satin" } }],
  [trxPatrolId, { unit:"38", label:"Mesa 38", paint:{ color:"#eff0e8", finish:"Gloss" } }],
  ["review-tacoma-single-cab", { unit:"14", label:"Pacific 14", paint:{ color:"#eaf2ed", finish:"Gloss" } }],
  ["review-cars3-ford-f-150-raptor", { unit:"26", label:"Dune 26", paint:{ color:"#e3d7ba", finish:"Satin" } }],
]);

export function pickupPatrol(id:string) {
  return packages.get(id);
}
