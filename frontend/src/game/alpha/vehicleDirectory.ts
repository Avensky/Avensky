import { strandId, harborId } from "../../vehicles/coastalEquipment.ts";
import { cityElectra, sheriffElectra, touringElectra } from "../../vehicles/electraFleet.ts";
import { AMBULANCE_ID } from "../../vehicles/emergency/emergencyLenses.ts";
import type { HEROES } from "../../store/alpha/alphaStore";
import { roadMetadata, type StagingTestVehicle } from "../../vehicles/stagingTestVehicles.ts";

type Hero = (typeof HEROES)[number];
export const VEHICLE_CLASSES = {
  all: "All", cars: "Cars", suvs: "SUVs", trucks: "Trucks", air: "Air", sea: "Water", special: "Special",
} as const;
export type VehicleFilter = keyof typeof VEHICLE_CLASSES;
type Category = Exclude<VehicleFilter, "all">;
export const VEHICLE_FILTERS = Object.keys(VEHICLE_CLASSES) as VehicleFilter[];
export const ACCESS_LABELS = { garage: "Garage", trial: "Fleet trial", preview: "Preview only" };
type Access = keyof typeof ACCESS_LABELS;

// The garage uses make/model labels. Keep the original hero and fleet names searchable
// and leave network IDs, career roles and the match roster untouched.
type Description = [group: string, type: string, name?: string, aliases?: string];
const models: Record<string, [Category, ...Description]> = {
  ae86: ["cars", "Sports cars", "Coupe", "Toyota AE86", "Corolla Trueno, Sprinter Trueno"],
  brz: ["cars", "Sports cars", "Sports coupe", "Subaru BRZ", "Coast 86 GT86 FR-S Rocket Bunny V1 V2 widebody"],
  camaro: ["cars", "Muscle cars", "Muscle car", "Chevrolet Camaro", "Chevy"],
  supra: ["cars", "Sports cars", "Sports coupe", "Toyota Supra"],
  mini: ["cars", "Compacts", "Hatchback", "MINI Cooper"],
  charger70: ["cars", "Muscle cars", "Muscle car", "1970 Dodge Charger R/T"],
  skyline34: ["cars", "Sports cars", "Sports coupe", "Nissan Skyline R34", "GT-R"],
  cx30: ["suvs", "Crossovers", "Crossover", "Mazda CX-30", "SUV"],
  landcruiser: ["suvs", "Off-road", "SUV", "Toyota Land Cruiser", "4x4"],
  fortuner: ["suvs", "Off-road", "SUV", "Toyota Fortuner", "4x4"],
  sierra: ["trucks", "Pickups", "Pickup", "GMC Sierra AT4X", "1500 off-road"],
  tank: ["special", "Tracked", "Tracked vehicle", "Vanguard", "armored"],
  enforcer: ["special", "Patrol", "Patrol car", "Marussia B2 Enforcer", "police"],
  interceptor: ["special", "Patrol", "Patrol car", "Police Interceptor"],
  timecar: ["special", "Gull-wing", "Gull-wing coupe", "Time Machine"],
  "hawaii-rescue": ["sea", "Naval", "Rescue cruiser", "USS Hawaii", "boat ship"],
  louisiana: ["sea", "Naval", "Battleship", "USS Louisiana", "boat ship"],
};

const fleet: Record<string, Description> = {
  [touringElectra]: ["Motorcycles", "Touring motorcycle", undefined, "Harley Davidson civilian base touring cruiser bike"],
  [sheriffElectra]: ["Patrol", "Police motorcycle", undefined, "Harley Davidson FLHTP highway patrol bike sheriff"],
  [cityElectra]: ["Patrol", "Police motorcycle", undefined, "Harley Davidson FLHTP city police bike"],
  [AMBULANCE_ID]: ["Service", "Ambulance", "EMS Ambulance", "Silverado Chevrolet Chevy Avensky EMS medical rescue emergency response paramedic"],
  "stage-supra-1998": ["Sports cars", "Sports coupe", "1998 Toyota Supra"],
  "stage-nissan-gt-r-black-edition": ["Patrol", "Patrol car", "Nissan GT-R Patrol", "police"],
  "stage-city-bus": ["Bus & van", "Transit bus", "City Bus", "passenger"],
  "review-tacoma-single-cab": ["Pickups", "Pickup", undefined, "Toyota Tacoma Single Cab work truck palm parcel delivery Mexican GTR Black Cherry twin turbo V8"],
  "review-cars3-ford-f-150-raptor": ["Pickups", "Pickup", undefined, "Ford F150 Raptor single cab short bed work truck Mexican GTR Canyon Copper twin turbo V8"],
  "review-vito-ambulance": ["Service", "Ambulance", undefined, "Mercedes Benz Vito EMS medical rescue paramedic van"],
  "review-shvan-92": ["Service", "Ambulance", undefined, "Shvan 92 EMS medical rescue paramedic van"],
  "review-s730-2016": ["Freight", "Road tractor", undefined, "Scania S730 S 730 V8 2016 diesel 4x2 two axle semi truck bobtail"],
  "review-tactical-44": ["Service", "Armored truck", undefined, "Sentinel 44 SWAT Tactical Transport AWD armored utility truck Border Patrol guard lightbar Palm rescue supplies"],
  "review-valley-32": ["Crossovers", "SUV", undefined, "Valley 32 Service SUV AWD police Border Patrol guard lightbar Palm courier"],
  "review-lightbody-85": ["Pickups", "Pickup", undefined, "Lightbody 1985 single cab classic compact off-road work truck Palm courier"],
  "review-colorado-z71": ["Pickups", "Pickup", undefined, "Chevrolet Chevy Colorado Z71 crew cab off-road work truck Palm courier"],
  "review-silverado-centennial": ["Pickups", "Pickup", undefined, "2018 Chevrolet Chevy Silverado Centennial work truck Palm utility"],
  "review-f150-raptor-crew": ["Pickups", "Pickup", undefined, "Ford F150 F-150 Raptor crew cab four door off-road work truck Palm courier"],
  "review-f450-platinum": ["Pickups", "Pickup", undefined, "Ford Super Duty F450 F-450 Platinum work truck dually diesel palm utility"],
  "review-cars3-2021-ram-1500-trx": ["Pickups", "Pickup", undefined, "Ram Dodge 1500 TRX 2021 stock supercharged V8 off-road work truck palm courier"],
  "review-tacoma-baja-sprint": ["Pickups", "Pickup", undefined, "Toyota Tacoma Baja Sprint off-road work truck palm parts courier"],
  [strandId]: ["Work pickups", "Rescue pickup", undefined, "work truck palm beach patrol supplies lifeguard silver strand rescue cans paddleboard"],
  "stage-van": ["Bus & van", "Van", "Work Van", "cargo delivery"],
  "stage-garbage-truck": ["Service", "Refuse truck", "Garbage Truck", "sanitation refuse waste collection"],
  "stage-heavy-truck-01": ["Freight", "Tractor trailer", undefined, "Heavy Truck 01 cargo pallets enclosed trailer"],
  "stage-heavy-truck-02": ["Freight", "Car carrier", undefined, "Heavy Truck 02 cargo car hauler double deck"],
  "stage-heavy-truck-03": ["Service", "Aerial lift", undefined, "Heavy Truck 03 utility boom basket cherry picker electrical truck electrician power line"],
  "stage-medium-truck": ["Freight", "Delivery truck", undefined, "Medium Truck cargo parcel liftgate lift gate tail lift loading elevator"],
  "stage-semi-truck-white-trailer": ["Freight", "Tractor trailer", "White Semi", "cargo 18 wheeler"],
  "stage-forklift": ["Equipment", "Forklift", "Industrial Forklift", "warehouse lift"],
  "stage-zbl-excavator": ["Equipment", "Excavator", "ZBL Excavator", "construction digger"],
  "stage-tatra-815": ["Equipment", "Dump truck", "Tatra 815", "construction tipper"],
  "stage-southwest-737": ["Airliners", "Airliner", "Boeing 737 MAX 8", "passenger jet Southwest"],
  "stage-ah-64": ["Helicopters", "Helicopter", "AH-64 Apache", "heli rotorcraft"],
  "stage-ah-64-detailed": ["Helicopters", "Helicopter", "AH-64 Apache HD", "heli rotorcraft"],
  "stage-rescue-helicopter": ["Helicopters", "Helicopter", "Rescue Helicopter", "heli rotorcraft"],
  [harborId]: ["Powerboats", "Inflatable", "Harbor RIB", "rigid inflatable speedboat marine rescue"],
  "stage-marina-red-center-console": ["Powerboats", "Center console", "Red T-Top"],
  "stage-marina-classic-wood-runabout": ["Powerboats", "Runabout", "Wooden Runabout", "speedboat"],
  "stage-marina-cruising-catamaran": ["Sailing", "Catamaran", "Cruising Catamaran", "sailboat"],
  "stage-marina-blue-sail-dinghy": ["Sailing", "Dinghy", "Blue Sail Dinghy", "sailboat"],
  "stage-iolla": ["Sailing", "Sailboat", "Iolla"],
  "stage-marina-solo-wood-kayak": ["Kayaks", "Single kayak", "Solo Kayak", "paddle one seat"],
  "stage-marina-tandem-wood-kayak": ["Kayaks", "Tandem kayak", "Tandem Kayak", "paddle two seat"],
  "stage-fishing-boat-glb": ["Fishing", "Fishing boat", "Green Hull"],
  "stage-fishing-boat-fbx": ["Fishing", "Fishing boat", "Wood Deck"],
  "stage-boa-activity-trawler": ["Fishing", "Trawler", "Boa Activity G"],
  "stage-marina-flybridge-cruiser": ["Yachts", "Cruiser", "Flybridge Cruiser"],
  "stage-marina-stepped-glass-superyacht": ["Yachts", "Superyacht", "Stepped Glass"],
  "stage-yacht": ["Yachts", "Motor yacht", "Motor Yacht"],
  "stage-frickies-yacht": ["Yachts", "Yacht", "Frickie’s Yacht"],
  "stage-container-ship": ["Large ships", "Container ship", "Container Ship", "cargo freight"],
  "stage-celebrity-cruise": ["Large ships", "Cruise ship", "Celebrity Cruise", "liner passenger"],
  "stage-uss-arizona": ["Naval", "Battleship"],
  "stage-uss-enterprise": ["Naval", "Aircraft carrier"],
  "stage-uss-nimitz": ["Naval", "Aircraft carrier"],
  "stage-arleigh-burke": ["Naval", "Destroyer"],
  "stage-uss-zumwalt": ["Naval", "Destroyer"],
  "stage-uss-oliver-hazard-perry": ["Naval", "Frigate", "USS O. H. Perry"],
  "stage-uss-virginia": ["Naval", "Submarine", "USS Virginia", "surface"],
};

export function heroClass(hero: Hero) {
  return models[hero.vehicle]?.[0] ?? "cars";
}

export function fleetClass(craft: StagingTestVehicle): Category {
  if (craft.motion === "boat") return "sea";
  if (craft.motion !== "ground") return "air";
  if (craft.id === "review-valley-32") return "suvs";
  if (craft.fleetGroup === "police") return "special";
  return craft.fleetGroup === "car" ? "cars" : "trucks";
}

function describeCraft(craft: StagingTestVehicle): Description {
  const row = roadMetadata.get(craft.id);
  if (row) {
    const group = row.kind === "SUV" ? "Off-road" : row.kind === "Van" ? "Bus & van" :
      row.kind === "Pickup" ? "Pickups" : row.kind === "Motorcycle" ? "Motorcycles" :
      row.kind === "Race car" ? "Race cars" : /civic|trueno/.test(row.id) ? "Compacts" :
      /camry|model-3|wrx/.test(row.id) ? "Sedans" : "Sports cars";
    return [group, row.kind, row.label, "normalized " + row.make +
      (row.id === "review-sierra-2500-hd-double-cab" ? " pickup utility work truck" :
       row.kind === "Van" ? " work van" :
       row.id === "review-civic-ek9-spoon" ? " Honda Civic EK9" :
       row.id === "review-gr-supra-lb-silhouette" ? " Toyota GR Supra LB Silhouette" :
       row.id === "review-wrx-sti-sti" ? " rally full kit" :
       row.id === "review-tacoma-baja" ? " Baja No. 27 Baja concept car off-road desert racing trophy truck" :
       /bomex|versus/.test(row.id) ? " racing gauges JZA80" : row.kind === "Motorcycle" ? " bike" : "")];
  }
  if (fleet[craft.id]) return fleet[craft.id];
  switch (craft.motion) {
    case "plane": return ["Jets", "Jet"];
    case "helicopter": return ["Helicopters", "Helicopter"];
    case "drone": return ["Drones", "Drone", craft.label.replace(" Quadcopter", ""), "quadcopter UAV"];
    case "boat": return ["Boats", "Boat"];
    default: return craft.fleetGroup === "car" ? ["Cars", "Car"] : ["Utility", "Utility vehicle"];
  }
}

function normalize(value: string) {
  return value.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]/gu, "");
}

export type VehicleEntry = {
  id: string;
  name: string;
  category: Category;
  group: string;
  type: string;
  access: Access;
  terms: string;
} & ({ hero: Hero; craft?: never } | { craft: StagingTestVehicle; hero?: never });

export function indexTerms(...values: string[]) {
  return values.map(normalize).join(" ");
}

/** Installed IDs come from the current release. A catalog entry never grants vehicle access. */
export function vehicleDirectory(heroes: readonly Hero[], vehicles: readonly StagingTestVehicle[], installed: ReadonlySet<string> = new Set()): VehicleEntry[] {
  return [
    ...heroes.map(hero => {
      const [category, group, type, name = hero.name, aliases = ""] = models[hero.vehicle] ?? ["cars", "Cars", "Car"];
      const terms = indexTerms(name, hero.name, hero.vehicle, hero.id, VEHICLE_CLASSES[category], group, type, aliases, hero.role, "garage customize");
      return { id: hero.id, name, category, group, type, terms, hero, access: "garage" as const };
    }),
    // The ambulance is not a reference preview. A future release must provide
    // the matching authoritative profile and verified asset before exposing it.
    ...vehicles.filter(craft => craft.id !== AMBULANCE_ID ||
      (installed.has(AMBULANCE_ID) && craft.motion === "ground" && craft.fleetGroup === "utility")).map(craft => {
      const category = fleetClass(craft);
      const [group, type, name = craft.label, aliases = ""] = describeCraft(craft);
      const access = installed.has(craft.id) ? "trial" as const : "preview" as const;
      const domain = category === "air" ? "aircraft" : category === "sea" ? "marine boat" : "ground";
      const terms = indexTerms(name, craft.label, craft.id, VEHICLE_CLASSES[category], craft.motion,
        group, type, aliases, domain, ACCESS_LABELS[access], category === "trucks" ? "utility" : "");
      return { id: craft.id, name, category, group, type, terms, craft, access };
    }),
  ];
}

export type CatalogFilters = { query: string; group: string; access: string };
export function filterVehicles(entries: VehicleEntry[], filter: VehicleFilter, query: string,
  termsFor?: (entry: VehicleEntry) => string) {
  const words = query.split(/\s+/).map(normalize).filter(Boolean);
  return entries.filter(entry => {
    if (filter !== "all" && entry.category !== filter) return false;
    if (!words.length) return true;
    const terms = termsFor?.(entry) ?? entry.terms;
    return words.every(word => terms.includes(word));
  });
}

// Counts describe the result of changing one control while keeping the other filters.
export function vehicleResults(entries: VehicleEntry[], category: VehicleFilter, { query, group, access }: CatalogFilters) {
  const section = entries.filter(item => category === "all" || item.category === category);
  const groups = [...new Set(section.map(item => item.group))].sort();
  const matches = filterVehicles(section, "all", query);
  const byGroup = matches.filter(item => !group || item.group === group);
  const byAccess = matches.filter(item => !access || item.access === access);
  return {
    groups: ["", ...groups].map(value => ({
      value, label: value || "All types", count: byAccess.filter(item => !value || item.group === value).length,
    })),
    accessModes: [["", "All access"], ...Object.entries(ACCESS_LABELS)].map(([value, label]) => ({
      value, label, count: byGroup.filter(item => !value || item.access === value).length,
    })),
    results: byAccess.filter(item => !group || item.group === group),
  };
}
