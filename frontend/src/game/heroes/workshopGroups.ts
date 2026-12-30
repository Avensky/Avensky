import { buildLabel, fleetFamilyLabel, groupFleet } from "../../vehicles/fleetFamilies.ts";
import { roadMetadata, workshopMetadata } from "../../vehicles/stagingTestVehicles.ts";
import { ACCESS_LABELS, filterVehicles, indexTerms, type CatalogFilters, type VehicleEntry, type VehicleFilter } from "../alpha/vehicleDirectory.ts";

export type GroupMode = "Class" | "Make" | "Size" | "Collection";
export type CatalogPosition = CatalogFilters & { anchor: number; mode: GroupMode; vehicleClass?: string; layerOpen?: boolean; ground?: boolean; favoritesOnly?: boolean };

// Display order and collections belong to this station. Do not reclassify career
// roles, change vehicle IDs, or expose uninstalled trials to the spawn menu.
const road: Record<string, [make: string, ...collections: string[]]> = {
  brz: ["Subaru", "Japanese icons", "Track day"],
  supra: ["Toyota", "Japanese icons", "Track day"],
  skyline34: ["Nissan", "Japanese icons", "Track day", "Classics"],
  ae86: ["Toyota", "Japanese icons", "Classics"],
  camaro: ["Chevrolet", "American muscle", "Track day"],
  charger70: ["Dodge", "American muscle", "Classics"],
  "stage-supra-1998": ["Toyota", "Japanese icons", "Track day", "Classics"],
  mini: ["MINI", "City driving", "Track day"],
  cx30: ["Mazda", "City driving", "Weekend trips"],
  landcruiser: ["Toyota", "Off-road", "Weekend trips"],
  fortuner: ["Toyota", "Off-road", "Weekend trips"],
  sierra: ["GMC", "Off-road", "Weekend trips"],
  "review-tacoma-baja": ["Toyota", "Off-road"],
  enforcer: ["Marussia", "Emergency response"],
  interceptor: ["Other", "Emergency response"],
  "stage-nissan-gt-r-black-edition": ["Nissan", "Emergency response"],
  timecar: ["Other", "Classics"],
};
// Career favorites use the vehicle ID. Some garage cards use a role as
// their hero ID (e.g. mechanic), while fleet cards already have vehicle IDs.
export const favoriteVehicleId = (item: VehicleEntry) => item.hero?.vehicle ?? item.id;
// Preserve the opening garage lineup, then group the entire directory even
// when the local file picker or the installed manifest changes order.
const featured = ["brz", "supra", "skyline34", "ae86", "camaro", "charger70", "stage-supra-1998"];
const sections = ["cars", "trucks", "air", "sea"];
const classes = ["Sports coupes", "Muscle cars", "Race cars", "Compacts", "Sedans", "SUVs & crossovers",
  "Pickups", "Patrol", "Specialty", "Motorcycles", "Work pickups", "Utility", "Bus & van", "Service",
  "Freight", "Equipment", "Tracked"];
const names = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
function rank(keys: string[], key: string) {
  const index = keys.indexOf(key);
  return index < 0 ? keys.length : index;
}
const accessOrder = { garage: 0, trial: 1, preview: 2 };
export function workshopOrder(a: VehicleEntry, b: VehicleEntry) {
  const ac = classNameFor(a), bc = classNameFor(b);
  return rank(featured, favoriteVehicleId(a)) - rank(featured, favoriteVehicleId(b)) ||
    rank(sections, family(a)) - rank(sections, family(b)) ||
    accessOrder[a.access] - accessOrder[b.access] ||
    rank(classes, ac) - rank(classes, bc) || names.compare(ac, bc) ||
    names.compare(fleetFamilyLabel(a.id) ?? a.name, fleetFamilyLabel(b.id) ?? b.name) ||
    names.compare(a.name, b.name) || a.id.localeCompare(b.id, "en");
}
function family(item: VehicleEntry) {
  if (item.category === "air" || item.category === "sea") return item.category;
  return item.group === "Tracked" || (item.category === "trucks" && item.group !== "Pickups") ? "trucks" : "cars";
}

const classNames: Record<string, string> = {
  "Sports cars": "Sports coupes", "Gull-wing": "Specialty", Crossovers: "SUVs & crossovers", "Off-road": "SUVs & crossovers",
};
export const classNameFor = (item: VehicleEntry) => classNames[item.group] ?? item.group;
const collections: Record<string, string[]> = {
  "Bus & van": ["City services"], Service: ["City services"], Freight: ["Heavy haulers"],
  Equipment: ["Work site"], Tracked: ["Work site"], Drones: ["Vertical flight"], Helicopters: ["Vertical flight"],
  Jets: ["Fixed wing"], Airliners: ["Fixed wing"], Powerboats: ["Marina"], Fishing: ["Marina"],
  Sailing: ["Marina", "Sail & paddle"], Kayaks: ["Marina", "Sail & paddle"], Yachts: ["Marina", "Cruising"],
  "Large ships": ["Ocean giants", "Cruising"], Naval: ["Naval fleet"],
};

// These are optional body kits on installed trials. Keep the original class,
// vehicle ID and family grouping, and leave reference-only previews unmarked.
function patrolTerms(item: VehicleEntry) {
  if (item.access !== "trial") return "";
  if (item.id === "review-camry-xv70-hybrid") return "Police city patrol sedan";
  if (item.id === "review-fortuner-sigma4") return "Police patrol SUV";
  return "";
}

function tags(item: VehicleEntry, mode: GroupMode): string[] {
  const details = road[favoriteVehicleId(item)];
  if (mode === "Collection" && workshopMetadata.has(item.id)) return ["City services"];
  if(item.id.startsWith("review-")){
    if(mode==="Make")return [roadMetadata.get(item.id)?.make ?? item.name.split(" ")[0]];
    if(mode==="Collection")return ["Normalized fleet", ...(details?.slice(1) ?? []), ...(patrolTerms(item) ? ["Emergency response"] : [])];
  }
  switch (mode) {
    case "Class": return [classNameFor(item)];
    case "Make": return [details?.[0] ?? "Other"];
    case "Size": {
      if (!item.craft) return [item.group === "Naval" ? "100 ft and up" : "Under 30 ft"];
      const feet = item.craft.dimensions[2] * 3.28084;
      return [feet < 30 ? "Under 30 ft" : feet < 100 ? "30 to <100 ft" : "100 ft and up"];
    }
    case "Collection": return details?.slice(1) ?? collections[item.group] ?? ["Other"];
  }
}

// Search class, make and collection labels across grouping modes. Keep these
// extra terms local to the workshop and reuse them as the player types.
const searchIndex = new WeakMap<VehicleEntry, string>();
function workshopTerms(item: VehicleEntry) {
  const cached = searchIndex.get(item);
  if (cached) return cached;
  const make = family(item) === "cars" ? tags(item, "Make") : [];
  const labels = indexTerms(classNameFor(item), fleetFamilyLabel(item.id) ?? "", buildLabel(item.id) ?? "",
    patrolTerms(item), ...make, ...tags(item, "Collection"));
  const terms = item.terms + " " + labels;
  searchIndex.set(item, terms);
  return terms;
}

export function workshopResults(entries: VehicleEntry[], category: VehicleFilter, position: CatalogPosition,
  activeId?: string | null, favorites: readonly string[] = []) {
  const { query, mode, group, access } = position;
  // Filter the authorized directory, never manufacture rows from saved IDs.
  // In Favorites each saved build gets its own card, including siblings.
  const saved = position.favoritesOnly ? new Set(favorites) : null;
  const cards = (items: VehicleEntry[]) => saved ? items : groupFleet(items, activeId);
  const section = entries.filter(item => (!saved || saved.has(favoriteVehicleId(item))) &&
    (category === "all" ? !position.ground || (family(item)!=="air" && family(item)!=="sea") : family(item) === category) &&
    (!position.vehicleClass || classNameFor(item) === position.vehicleClass));
  const matches = filterVehicles(section, "all", query, workshopTerms);
  const values = new Map(section.map(item => [item, tags(item, mode)]));
  const options = [...new Set([...values.values()].flat())];
  if (mode === "Make") options.sort();
  const inGroup = (item: VehicleEntry, value: string) => !value || values.get(item)!.includes(value);
  const byAccess = matches.filter(item => !access || item.access === access);
  const byGroup = matches.filter(item => inGroup(item, group));
  const all = category === "cars" ? "All road vehicles" : "All vehicles";
  return {
    groups: ["", ...options].map(value => ({
      value, label: value || all, count: cards(byAccess.filter(item => inGroup(item, value))).length,
      example: value ? section.find(item => inGroup(item, value)) : undefined,
    })),
    accessModes: [["", "All access"], ...Object.entries(ACCESS_LABELS)].map(([value, label]) => ({
      value, label, count: cards(byGroup.filter(item => !value || item.access === value)).length,
    })),
    // Filter first so a search or trial filter can still select an alternate build.
    results: cards(byGroup.filter(item => !access || item.access === access)),
  };
}
