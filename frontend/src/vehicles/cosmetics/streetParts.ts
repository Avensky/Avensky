import { DEFAULT_WINDOW_TONE, WINDOW_TONES, type WindowTone } from "../../game/preview/windowTones.ts";
import { pickupPatrol, validPickupPatrol, type PickupPatrol } from "./pickupPatrol.ts";
import { validRemovedProps, type PickupProp } from "./pickupEquipment.ts";
import { finishes, type TrialStyle } from "./trialFinish.ts";

export const streetSlots = ["cooler", "exhaust", "lowered", "wideRear", "cover", "turbos", "aero"] as const;
export const streetRims = ["factory", "polished", "bronze"] as const;
export type StreetParts = Readonly<Record<typeof streetSlots[number], boolean> & {
  rims: typeof streetRims[number];
  patrol?: PickupPatrol;
  openBed?: true;
  landscaping?: true;
  removed?: readonly PickupProp[];
}>;
export type StreetLook = { parts: StreetParts; paint: TrialStyle; tone: WindowTone };

const tacoma = "review-tacoma-single-cab";
const ford = "review-cars3-ford-f-150-raptor";
export function streetPickup(id:string):boolean {
  return id === tacoma || id === ford;
}

const fordSlots = streetSlots.filter(slot=>slot!=="aero");
export function streetSlotsFor(id:string) {
  return id === tacoma ? streetSlots : id === ford ? fordSlots : [];
}

export const factoryStreet: StreetLook = {
  parts:{ cooler:false, exhaust:false, lowered:false, wideRear:false, cover:false, turbos:false, aero:false, rims:"factory" },
  paint:{ color:"", finish:"Gloss" }, tone:DEFAULT_WINDOW_TONE,
};

export function streetPackage(id:string) {
  if (!streetPickup(id)) return;
  const cherry = id === tacoma;
  const look: StreetLook = {
    paint:{ color:cherry ? "#750c21" : "#e16224", finish:"Metallic" },
    parts:{ cooler:true, exhaust:true, lowered:true, wideRear:true, cover:cherry, turbos:true, aero:cherry,
      rims:cherry ? "polished" : "bronze" },
    tone:cherry ? "dark-smoke" : "light-smoke",
  };
  return { label:cherry ? "Black Cherry" : "Canyon Copper", look };
}

// The bed cover and a grounds crew load occupy the same space. Keep
// both changes in one draft, and preserve the canonical old save shape.
export function pickupBed(parts:StreetParts, slot:"cover"|"landscaping"):StreetParts {
  const {landscaping,...plain}=parts;
  if (slot==="cover")return {...plain,cover:!parts.cover};
  return landscaping ? plain : {...plain,cover:false,landscaping:true};
}

// Reject incomplete and unknown choices, including foreign material and asset names.
export function parseStreetLook(raw:string | null, id?:string):StreetLook | undefined {
  if (!raw) return;
  try {
    const {parts:saved,paint,tone} = JSON.parse(raw);
    // Validate the optional body configuration separately from the universal slots.
    const {openBed,...parts} = saved;
    if (openBed !== undefined && (id !== "review-silverado-centennial" || openBed !== true)) return;
    // Existing per-copy saves have no patrol block. Only accept a complete block when present.
    const patrol = parts.patrol;
    if (patrol !== undefined && (!validPickupPatrol(patrol,id) || (id && !pickupPatrol(id)))) return;
    if (parts.removed !== undefined && !validRemovedProps(id,parts.removed)) return;
    if (parts.landscaping !== undefined && (id !== ford || parts.landscaping !== true || parts.cover)) return;
    if (Object.keys(parts).length !== streetSlots.length + 1 + Number(!!patrol) + Number(!!parts.removed) + Number(!!parts.landscaping) ||
        !streetSlots.every(slot => typeof parts[slot] === "boolean") || !streetRims.includes(parts.rims) ||
        typeof paint.color !== "string" || !/^(?:#[0-9a-f]{6})?$/i.test(paint.color) ||
        typeof paint.finish !== "string" || !Object.hasOwn(finishes,paint.finish) ||
        typeof tone !== "string" || !Object.hasOwn(WINDOW_TONES,tone)) return;
    // A copied single-cab look must never switch on its performance or rim settings.
    if (id && !streetPickup(id) && (parts.rims!=="factory" || streetSlots.some(key=>parts[key]))) return;
    return {parts:saved,paint:{color:paint.color,finish:paint.finish},tone:tone as WindowTone};
  } catch { return; }
}
