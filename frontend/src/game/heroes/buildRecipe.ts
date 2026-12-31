import { buildFor, fittedSetting, installSuspension, rideFor, ridePresets, saveBuild, saveRide, saveTires, stockRide, type Ride } from "../../net/rideSetup.ts";
import { isSetting, kits, sameRide, supportsActiveSuspension, supportsFleetSetup, supportsHydraulics, suspensionSettings, type SettingId } from "../../net/suspensionKits.ts";
import { allTerrainTires, validTireSetup, supportsTires, tiresFor, type TireSetup } from "../../net/tireSetup.ts";
import { ae86Slots, normalizeAe86Parts } from "../../vehicles/cosmetics/ae86Parts.ts";
import { availableSlots, kitLabels, normalizeBodyKit } from "../../vehicles/cosmetics/bodyKits.ts";
import { fitsHood, normalizeHood } from "../../vehicles/cosmetics/hoodOptions.ts";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts.ts";
import { normalizePanelPaint } from "../../vehicles/cosmetics/panelPaint.ts";
import { getVehicleTuningLimits } from "./vehiclePerformance.ts";
import { canFitWheels, editWheels, initialWheels, type Wheel } from "./wheelStudio.ts";

// The recipe belongs to a chassis. Installed settings belong to its selected copy.
// A partial selection changes only that subsystem, never power or nitrous inventory.
export type RunningGear = {
  suspension?: { ride:Ride; setting:SettingId|null; stage:number };
  tires?: { setup:TireSetup; stage:number };
};

export function installedGear(vehicle:string):RunningGear {
  if (!supportsTires(vehicle)) return {};
  const {stages} = buildFor(vehicle);
  return {
    suspension:{ride:rideFor(vehicle),setting:fittedSetting(vehicle),stage:stages.suspension ?? 0},
    tires:{setup:tiresFor(vehicle),stage:stages.tires ?? 0},
  };
}

// Device presets are untrusted. Check both groups before staging either one.
export function validGear(vehicle:string, gear:RunningGear) {
  if (!supportsTires(vehicle) || !gear || typeof gear!=="object" || (!gear.tires && !gear.suspension) ||
      (Object.hasOwn(gear,"suspension") && !gear.suspension) || (Object.hasOwn(gear,"tires") && !gear.tires)) return false;
  const max = supportsFleetSetup(vehicle) ? 0 : getVehicleTuningLimits(vehicle).maxStage;
  const stage = (n:number) => Number.isInteger(n) && n>=0 && n<=max;
  if (gear.suspension) {
    const {ride,setting} = gear.suspension;
    if (!stage(gear.suspension.stage) || !ride || Object.keys(ride).length!==Object.keys(stockRide).length ||
        !(Object.keys(stockRide) as (keyof Ride)[]).every(k=>Number.isInteger(ride[k]) && Math.abs(ride[k])<=2)) return false;
    if (setting!==null && (!isSetting(setting) || !sameRide(ride,suspensionSettings[setting].ride) ||
        (suspensionSettings[setting].kit==="hydraulic" && !supportsHydraulics(vehicle)) ||
        (suspensionSettings[setting].kit==="air" && !supportsActiveSuspension(vehicle)))) return false;
  }
  if (gear.tires) {
    const {setup} = gear.tires;
    if (!stage(gear.tires.stage) || !validTireSetup(vehicle,setup)) return false;
  }
  return true;
}

// Older Dry Sport presets included the paid spring marker. Restore just the
// validated conventional rates for drivers without that kit.
function ownedSetting(gear: RunningGear, unlocked: readonly string[]) {
  const id = gear.suspension?.setting;
  return id === "sport" && !unlocked.includes("springs") ? null : id;
}

export function gearIssue(vehicle:string, gear:RunningGear, unlocked:readonly string[]) {
  if (!validGear(vehicle,gear)) return "Setup unavailable";
  const id = ownedSetting(gear,unlocked);
  const kit = id && kits.find(k=>k.id===suspensionSettings[id].kit);
  return kit && !unlocked.includes(kit.id) ? "Unlock "+kit.title.toLowerCase()+" first" : "";
}

export function gearLabel({suspension,tires}:RunningGear) {
  const tune = suspension?.setting ? suspensionSettings[suspension.setting].label :
    Object.keys(ridePresets).find(key=>suspension && sameRide(ridePresets[key],suspension.ride)) ?? "Custom";
  return [suspension && tune+" suspension · Stage "+suspension.stage, tires && tires.setup.compound+" tires · Stage "+tires.stage]
    .filter(Boolean).join(" / ");
}

export function commitGear(vehicle:string, gear:RunningGear, unlocked:readonly string[],
  onStagesChange?:(stages:Record<string,number>)=>void) {
  if (gearIssue(vehicle,gear,unlocked)) return false;
  const {suspension,tires} = gear;
  const stages = {...buildFor(vehicle).stages};
  // The existing ride store keeps a session copy even if browser storage is full.
  if (tires) {
    saveTires(vehicle,tires.setup);
    stages.tires = tires.stage;
  }
  if (suspension) {
    const setting = ownedSetting(gear,unlocked);
    if (setting) installSuspension(vehicle,setting);
    else saveRide(vehicle,suspension.ride);
    stages.suspension = suspension.stage;
  }
  if (onStagesChange) onStagesChange(stages);
  else saveBuild(vehicle,{stages});
  return true;
}

function wheelSetup(vehicle:string, look:HeroAppearance) {
  const {rimStyle,rimColor} = look;
  return look.wheels ?? editWheels(initialWheels(vehicle),"both",{
    ...(rimColor?.startsWith("#") ? {face:rimColor} : {}),
    ...(rimStyle==="mesh" || rimStyle==="wire" || rimStyle==="turbine" ? {rim:rimStyle} : {}),
  });
}

// The tread is cosmetic. Only the installed tire setup and suspension tune feed physics.
export function trailPackage(vehicle:string, current:HeroAppearance, kit:"rally"|"baja") {
  if (!fitsHood(vehicle) || !supportsTires(vehicle) || !canFitWheels(vehicle) || current.ae86_parts?.hood==="mesa") return null;
  const {stages} = buildFor(vehicle);
  return {
    look:{trailKit:kit,wheels:editWheels(wheelSetup(vehicle,current),"both",{tread:kit==="rally"?"at":"mud"})},
    gear:{
      suspension:{ride:kit==="rally"?ridePresets.Rally:ridePresets.Baja,setting:null,stage:stages.suspension ?? 0},
      tires:{setup:allTerrainTires,stage:stages.tires ?? 0},
    },
  };
}

export function bodyParts(vehicle:string, style:HeroAppearance) {
  const {ae86_parts,coast_base,coast_kit,roofStyle,trailKit,trunkProp} = style;
  return {...normalizeBodyKit(style,vehicle),...normalizeHood(style,vehicle),ae86_parts,coast_base,coast_kit,roofStyle,trailKit,trunkProp};
}

type Piece = {id:string; label:string; patch:Partial<HeroAppearance>};
export function recipePieces(vehicle:string, style:Required<HeroAppearance>, current:Required<HeroAppearance>) {
  const {body,skin,finish,metallic,wrap,hoodShell,hoodVents,trailKit,roofStyle,trunkProp,coast_base,coast_kit,seats} = style;
  const pieces:Piece[] = [
    {id:"paint",label:"Paint & graphics",patch:{body,skin,finish,metallic,wrap,...normalizePanelPaint(style,vehicle)}},
  ];
  const coast = current.coast_base!=="brz";
  const wide = current.coast_kit!=="stock";
  for (const slot of availableSlots(vehicle)) {
    if (coast && (!wide || (slot!=="spoiler" && slot!=="rearBumper"))) continue;
    pieces.push({id:slot,label:kitLabels[slot][0],patch:{[slot]:style[slot]}});
  }
  if (!current.ae86_parts.hood && fitsHood(vehicle)) {
    if (!coast) pieces.push({id:"hood",label:"Hood",patch:{hoodShell}},{id:"vents",label:"Hood vents",patch:{hoodVents}});
    pieces.push({id:"trail",label:"Off-road equipment",patch:{trailKit}});
  }
  if (vehicle==="camaro") pieces.push({id:"roof",label:"Roof",patch:{roofStyle}});
  if (vehicle==="sierra") pieces.push({id:"cab",label:"Cab",patch:{roofStyle}});
  if (vehicle==="brz") {
    pieces.push({id:"coast",label:"Base & widebody",patch:{coast_base,coast_kit}},
      {id:"trunk",label:"Trunk bottle",patch:{trunkProp}},{id:"seats",label:"Seats",patch:{seats}});
  }
  if (vehicle==="ae86") {
    const labels = {wing:"Rear wing",skirts:"Side skirts",fogs:"Fog lamps",hood:"Carbon hood",arches:"Wheel arches"};
    for (const slot of ae86Slots) {
      const ae86_parts = normalizeAe86Parts({...current.ae86_parts,[slot]:style.ae86_parts[slot]});
      pieces.push({id:"ae86-"+slot,label:labels[slot],patch:ae86_parts.hood ? {ae86_parts,trailKit:"factory"} : {ae86_parts}});
    }
  }
  if (canFitWheels(vehicle)) {
    const source=wheelSetup(vehicle,style), target=wheelSetup(vehicle,current);
    const combine = (rim:Wheel,{tire,tread,wall,tireWidth}:Wheel) => ({...rim,tire,tread,wall,tireWidth});
    pieces.push({id:"wheels",label:"Complete wheels",patch:{wheels:style.wheels,rimColor:style.rimColor,rimStyle:style.rimStyle}},
      {id:"rims",label:"Rims only",patch:{wheels:{front:combine(source.front,target.front),rear:combine(source.rear,target.rear)}}},
      {id:"rubber",label:"Tread & sidewalls",patch:{wheels:{front:combine(target.front,source.front),rear:combine(target.rear,source.rear)}}});
  }
  return pieces;
}
