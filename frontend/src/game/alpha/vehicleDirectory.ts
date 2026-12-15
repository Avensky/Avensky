import type { HEROES } from "../../store/alpha/alphaStore";
import type { StagingTestVehicle } from "../../vehicles/stagingTestVehicles";

type Hero = (typeof HEROES)[number];
export const VEHICLE_CLASSES = {
  all: "All", cars: "Cars", suvs: "SUVs", trucks: "Trucks", air: "Air", sea: "Water", special: "Special",
} as const;
export type VehicleFilter = keyof typeof VEHICLE_CLASSES;
type Category = Exclude<VehicleFilter, "all">;
export const VEHICLE_FILTERS = Object.keys(VEHICLE_CLASSES) as VehicleFilter[];

const models: Record<string, [Category, string, string]> = {
  ae86: ["cars", "Coupe", "Toyota Corolla Trueno"],
  brz: ["cars", "Sports coupe", "Subaru"],
  camaro: ["cars", "Muscle car", "Chevrolet Chevy"],
  supra: ["cars", "Sports coupe", "Toyota"],
  mini: ["cars", "Hatchback", "compact"],
  charger70: ["cars", "Muscle car", "Dodge"],
  skyline34: ["cars", "Sports coupe", "Nissan GT-R"],
  cx30: ["suvs", "Crossover", "Mazda SUV"],
  landcruiser: ["suvs", "SUV", "Toyota off-road"],
  fortuner: ["suvs", "SUV", "Toyota off-road"],
  sierra: ["trucks", "Pickup", "GMC 1500 off-road"],
  tank: ["special", "Tracked vehicle", "armored"],
  enforcer: ["special", "Patrol car", "police"],
  interceptor: ["special", "Patrol car", "police"],
  timecar: ["special", "Gull-wing coupe", "time machine"],
  "hawaii-rescue": ["sea", "Rescue cruiser", "boat ship"],
  louisiana: ["sea", "Battleship", "boat ship"],
};

export function heroClass(hero: Hero) {
  return models[hero.vehicle]?.[0] ?? "cars";
}

export function fleetClass(craft: StagingTestVehicle): Category {
  if (craft.motion === "boat") return "sea";
  if (craft.motion !== "ground") return "air";
  return craft.fleetGroup === "car" ? "cars" : "trucks";
}

export function fleetType(craft: StagingTestVehicle) {
  if (craft.motion !== "ground") {
    return { boat: "Boat", plane: "Plane", helicopter: "Helicopter", drone: "Drone" }[craft.motion];
  }
  return craft.fleetGroup === "car" ? "Car" : craft.fleetGroup === "truck" ? "Truck" : "Utility vehicle";
}

function normalize(value: string) {
  return value.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]/gu, "");
}

export type VehicleEntry = {
  id: string;
  name: string;
  category: Category;
  type: string;
  terms: string;
} & ({ hero: Hero; craft?: never } | { craft: StagingTestVehicle; hero?: never });

const trialAliases: Record<string, string> = {
  "stage-supra-1998": "Toyota",
  "stage-nissan-gt-r-black-edition": "Police",
};

function indexTerms(...values: string[]) {
  return values.map(normalize).join(" ");
}

/** Index once per installed release. Never inspect models or start loaders for search. */
export function vehicleDirectory(heroes: readonly Hero[], fleet: readonly StagingTestVehicle[]): VehicleEntry[] {
  return [
    ...heroes.map(hero => {
      const category = heroClass(hero);
      const [, type, aliases] = models[hero.vehicle] ?? [category, "Car", ""];
      const terms = indexTerms(hero.name, hero.vehicle, hero.id, VEHICLE_CLASSES[category], type, aliases, hero.role, "customize");
      return { id: hero.id, name: hero.name, category, type, terms, hero };
    }),
    ...fleet.map(craft => {
      const category = fleetClass(craft);
      const type = fleetType(craft);
      const aliases = category === "air" ? "aircraft" : category === "sea" ? "marine" : "ground";
      const terms = indexTerms(craft.label, craft.id, VEHICLE_CLASSES[category], type, aliases, trialAliases[craft.id] ?? "", "fleet trial");
      return { id: craft.id, name: craft.label, category, type, terms, craft };
    }),
  ];
}

export function filterVehicles(entries: VehicleEntry[], filter: VehicleFilter, query: string) {
  const words = query.split(/\s+/).map(normalize).filter(Boolean);
  return entries.filter(entry => (filter === "all" || entry.category === filter)
    && words.every(word => entry.terms.includes(word)));
}
