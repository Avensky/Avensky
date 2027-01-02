import { valleyService, type ServiceBar, type ValleyService } from "../valley/services.ts";
import type { TrialStyle } from "./trialFinish.ts";

export const patrolSlots = ["graphics", "lightbar", "guard"] as const;
export const policeStyle = { graphics:"policeGraphics", guard:"policeGuard", lightbar:"policeLightbar" } as const;
type Slot = typeof patrolSlots[number];
type PoliceStyle = typeof policeStyle[keyof typeof policeStyle];
// The original three booleans still control the installed slots. The optional
// flags choose a different style for specific equipment on a supported vehicle.
export type PickupPatrol = Readonly<Record<Slot, boolean> & Partial<Record<PoliceStyle, true>> & {
  service?:ValleyService["id"];
  serviceLightbar?:ServiceBar;
}>;
export const fullPatrol: PickupPatrol = { graphics:true, lightbar:true, guard:true };

export const f450PatrolId = "review-f450-platinum";
export const trxPatrolId = "review-cars3-2021-ram-1500-trx";

export const coloradoPatrolId = "review-colorado-z71";
export const centennialPatrolId = "review-silverado-centennial";
export const crewPatrolId = "review-f150-raptor-crew";
export const crewKit = {
  unit:"62", label:"Ridge 62", stock:"#567c7f",
  paint:{color:"#d4e0d8",finish:"Metallic"}, policePaint:{color:"#182e49",finish:"Metallic"},
} as const;
export const crewPolice: PickupPatrol = {
  ...fullPatrol, policeGraphics:true, policeGuard:true, policeLightbar:true,
};

export const transportId = "review-tactical-44";
export const transportKit = {
  unit:"44", label:"Sentinel 44", stock:"#586269",
  paint:{color:"#f4f6f2",finish:"Satin"}, policePaint:{color:"#1e2934",finish:"Matte"},
} as const;

export const valleyId = "review-valley-32";
export const valleyKit = {
  unit:"32", label:"Valley 32", stock:"#2a3d49",
  paint:{color:"#eff3ee",finish:"Gloss"}, policePaint:{color:"#122538",finish:"Gloss"},
} as const;
export const valleyPolice: PickupPatrol = {...fullPatrol, policeGraphics:true, policeLightbar:true};

export function validPickupPatrol(value:unknown,id?:string):value is PickupPatrol {
  if (!value || typeof value!=="object" || Array.isArray(value)) return false;
  const parts=value as Record<string,unknown>;
  if (!patrolSlots.every(slot=>typeof parts[slot]==="boolean")) return false;
  let count:number=patrolSlots.length;
  for (const [slot,flag] of Object.entries(policeStyle)) {
    if (!Object.hasOwn(parts,flag)) continue;
    // Only the Crew Cab replaces its guard. The SUV and transport share one guard style and
    // let the player change the side graphics and bar colors independently.
    const compatible=id===crewPatrolId || ((id===valleyId || id===transportId) && slot!=="guard");
    if (!compatible || !parts[slot] || parts[flag]!==true) return false;
    count++;
  }
  if (Object.hasOwn(parts,"service")) {
    if (id!==valleyId || !parts.graphics || parts.policeGraphics || !valleyService(parts.service)) return false;
    count++;
  }
  if (Object.hasOwn(parts,"serviceLightbar")) {
    if (id!==valleyId || !parts.lightbar || parts.policeLightbar ||
        (parts.serviceLightbar!=="amber" && parts.serviceLightbar!=="fire")) return false;
    count++;
  }
  return Object.keys(parts).length===count;
}

export function patrolSelected(parts:PickupPatrol,slot:Slot,police=false) {
  if ((slot==="graphics" && parts.service) || (slot==="lightbar" && parts.serviceLightbar)) return false;
  return parts[slot] && !!parts[policeStyle[slot]]===police;
}

export function togglePatrolPart(parts:PickupPatrol,slot:Slot,police=false) {
  const enable=!patrolSelected(parts,slot,police);
  const next={...parts,[slot]:enable};
  if (slot==="graphics") delete next.service;
  if (slot==="lightbar") delete next.serviceLightbar;
  const flag=policeStyle[slot];
  if (police && enable) next[flag]=true;
  else delete next[flag];
  return patrolSlots.some(key=>next[key]) ? next : undefined;
}

export function servicePatrol(service:ValleyService):PickupPatrol {
  const bar=service.bar==="police" ? {policeLightbar:true as const} : {serviceLightbar:service.bar};
  return {...fullPatrol,guard:service.guard,service:service.id,...bar};
}

export function toggleServiceBar(parts:PickupPatrol,bar:ServiceBar):PickupPatrol | undefined {
  const next={...parts,lightbar:parts.serviceLightbar!==bar};
  delete next.policeLightbar;
  if (next.lightbar) next.serviceLightbar=bar;
  else delete next.serviceLightbar;
  return patrolSlots.some(key=>next[key]) ? next : undefined;
}

type PatrolPackage = { unit:string; label:string; paint:TrialStyle; stock?:string };
const packages = new Map<string,PatrolPackage>([
  [valleyId, valleyKit],
  [transportId, transportKit],
  [coloradoPatrolId, { unit:"71", label:"Canyon 71", stock:"#d46d3d", paint:{ color:"#ede3ca", finish:"Satin" } }],
  [centennialPatrolId, { unit:"18", label:"Summit 18", stock:"#6087a6", paint:{ color:"#eff3ee", finish:"Gloss" } }],
  [crewPatrolId, crewKit],
  [f450PatrolId, { unit:"45", label:"Sierra 45", paint:{ color:"#e5dabc", finish:"Satin" } }],
  [trxPatrolId, { unit:"38", label:"Mesa 38", paint:{ color:"#eff0e8", finish:"Gloss" } }],
  ["review-tacoma-single-cab", { unit:"14", label:"Pacific 14", paint:{ color:"#eaf2ed", finish:"Gloss" } }],
  ["review-cars3-ford-f-150-raptor", { unit:"26", label:"Dune 26", paint:{ color:"#e3d7ba", finish:"Satin" } }],
]);

export function pickupPatrol(id:string) {
  return packages.get(id);
}
