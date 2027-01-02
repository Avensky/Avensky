import { assetAvailable } from "../../assets/runtimeAssets.ts";
import { crewEquipmentUrl } from "../../vehicles/cosmetics/crewEquipment.ts";
import { valleyServices } from "../../vehicles/valley/services.ts";
import { workServices } from "../../vehicles/cosmetics/workServices.ts";
import { crewPatrolId, pickupPatrol, valleyId } from "../../vehicles/cosmetics/pickupPatrol.ts";
import { isElectraGlide, touringElectra } from "../../vehicles/electraFleet.ts";
import { AMBULANCE_ID } from "../../vehicles/emergency/emergencyLenses.ts";
import { buildLabel, fleetFamilyLabel, groupFleet } from "../../vehicles/fleetFamilies.ts";
import { roadMetadata, workshopMetadata } from "../../vehicles/stagingTestVehicles.ts";
import { borderPatrolLabel, policeEquipmentLabel } from "./vehicleMenuFlow.ts";
import { ACCESS_LABELS, filterVehicles, indexTerms, type CatalogFilters, type VehicleEntry, type VehicleFilter } from "../alpha/vehicleDirectory.ts";

// Role tabs belong to the workshop. Career and spawn filters stay independent.
export type WorkshopCategory = VehicleFilter | "law";
export type GroupMode = "Class" | "Make" | "Size" | "Collection";
export type CatalogPosition = CatalogFilters & {
  anchor: number;
  mode: GroupMode;
  within?: Partial<Record<GroupMode, string>>;
  layerOpen?: boolean;
  favoritesOnly?: boolean;
};

// Recount one facet without losing any of the other active constraints.
// The focused facet uses group. Each remaining value lives only in within.
export function focusGroup(position: CatalogPosition, mode: GroupMode): CatalogPosition {
  if (mode === position.mode) return position;
  const within = { ...position.within };
  const group = within[mode] ?? "";
  delete within[mode];
  if (position.group) within[position.mode] = position.group;
  return { ...position, mode, group, within };
}

export function activeFilters(position: CatalogPosition) {
  return [position.query.trim(), ...Object.values(position.within ?? {}), position.group, ACCESS_LABELS[position.access as keyof typeof ACCESS_LABELS]]
    .filter(Boolean);
}

// Display order and collections belong to this station. Do not reclassify career
// roles, change vehicle IDs, or expose uninstalled trials to the spawn menu.
const road: Record<string, [make: string, ...collections: string[]]> = {
  brz: ["Subaru", "Japanese icons", "Track day"],
  supra: ["Toyota", "Japanese icons", "Track day"],
  skyline34: ["Nissan", "Japanese icons", "Track day", "Classics"],
  ae86: ["Toyota", "Japanese icons", "Classics"],
  "review-shelby-gt500-2013": ["Ford", "American muscle"],
  "review-shelby-gt500-patrol-2013": ["Ford", "American muscle"],
  "review-shelby-gt500-eleanor-1967": ["Ford", "American muscle", "Classics"],
  camaro: ["Chevrolet", "American muscle", "Track day"],
  "review-viper-gts-patrol-2013": ["Dodge", "Emergency response"],
  "review-charger-patrol": ["Dodge", "Emergency response"],
  charger70: ["Dodge", "American muscle", "Classics"],
  "stage-supra-1998": ["Toyota", "Japanese icons", "Track day", "Classics"],
  mini: ["MINI", "City driving", "Track day"],
  cx30: ["Mazda", "City driving", "Weekend trips"],
  landcruiser: ["Toyota", "Off-road", "Weekend trips"],
  "review-hummer-h1": ["Hummer", "Off-road"],
  fortuner: ["Toyota", "Off-road", "Weekend trips"],
  sierra: ["GMC", "Off-road", "Weekend trips"],
  "review-tacoma-single-cab": ["Toyota", "Weekend trips"],
  "review-cars3-ford-f-150-raptor": ["Ford", "American muscle", "Weekend trips"],
  "review-vito-ambulance": ["Mercedes-Benz", "Emergency response", "City services"],
  "review-shvan-92": ["Shvan", "Emergency response", "City services"],
  "review-s730-2016": ["Scania", "Heavy haulers"],
  "review-tactical-44": ["Avensky"],
  "review-valley-32": ["Avensky", "City services", "Emergency response"],
  "review-lightbody-85": ["Lightbody", "Classics", "Off-road", "Weekend trips"],
  "review-colorado-z71": ["Chevrolet", "Off-road", "Weekend trips"],
  "review-silverado-centennial": ["Chevrolet", "Off-road", "Weekend trips"],
  "review-f150-raptor-crew": ["Ford", "Off-road", "Weekend trips"],
  "review-f450-platinum": ["Ford", "Off-road", "Weekend trips"],
  "review-cars3-2021-ram-1500-trx": ["Ram", "Off-road", "American muscle"],
  "review-tacoma-baja": ["Toyota", "Off-road"],
  "review-tacoma-baja-sprint": ["Toyota", "Off-road"],
  [AMBULANCE_ID]: ["Avensky", "Emergency response", "City services"],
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
const featured = Object.keys(road);
const sections = ["cars", "trucks", "law", "air", "sea"];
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
    rank(sections, primarySection(a)) - rank(sections, primarySection(b)) ||
    accessOrder[a.access] - accessOrder[b.access] ||
    rank(classes, ac) - rank(classes, bc) || names.compare(ac, bc) ||
    names.compare(fleetFamilyLabel(a.id) ?? a.name, fleetFamilyLabel(b.id) ?? b.name) ||
    names.compare(a.name, b.name) || a.id.localeCompare(b.id, "en");
}
const militaryAircraft = new Set([
  "stage-ah-64", "stage-ah-64-detailed", "stage-rafale-m", "stage-f-16", "stage-su47-berkut", "stage-tu222",
]);

// A patrol kit adds a second way to find an installed civilian build.
// Browsing a tab never applies equipment or changes the saved loadout.
export function lawClass(item: VehicleEntry) {
  if (item.group === "Patrol" || patrolTerms(item)) return "Patrol";
  if (item.group === "Tracked" || item.group === "Naval" || militaryAircraft.has(item.id)) return "Military";
  return undefined;
}

export function primarySection(item: VehicleEntry) {
  if (item.group === "Patrol") return "law";
  if (item.id === "review-sierra-2500-hd-double-cab") return "trucks";
  if (item.category === "air" || item.category === "sea") return item.category;
  return item.group === "Tracked" || (item.category === "trucks" && item.group !== "Pickups") ? "trucks" : "cars";
}

const classNames: Record<string, string> = {
  "Sports cars": "Sports coupes", "Gull-wing": "Specialty", Crossovers: "SUVs & crossovers", "Off-road": "SUVs & crossovers",
};
export const classNameFor = (item: VehicleEntry) =>
  item.id === "review-sierra-2500-hd-double-cab" ? "Work pickups" : classNames[item.group] ?? item.group;

export function inSection(item: VehicleEntry, category: WorkshopCategory) {
  if (category === "law") return !!lawClass(item);
  // Keep the existing work route and its parcel jobs available in Utility.
  if (category === "trucks" && workshopMetadata.has(item.id)) return true;
  return category === "all" || primarySection(item) === category;
}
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
  const pickup = pickupPatrol(item.id);
  if (pickup) {
    const police = item.id === crewPatrolId && assetAvailable(crewEquipmentUrl);
    return borderPatrolLabel + " " + pickup.label + (police ? " " + policeEquipmentLabel + " push bar lightbar police livery graphics unit 62" : "");
  }
  if (item.id === "review-camry-xv70-hybrid") return "Police city patrol sedan";
  if (item.id === "review-fortuner-sigma4") return "Police patrol SUV";
  return "";
}

function tags(item: VehicleEntry, mode: GroupMode): string[] {
  const details = road[favoriteVehicleId(item)];
  if (workshopMetadata.has(item.id)) {
    if (mode === "Make" && details) return [details[0]];
    if (mode === "Collection" && item.group === "Freight") return ["Heavy haulers"];
    if (mode === "Collection") return ["City services", ...(details?.slice(1) ?? []), ...(patrolTerms(item) ? ["Emergency response"] : [])];
  }
  if (isElectraGlide(item.id)) {
    if (mode === "Make") return ["Harley-Davidson"];
    if (mode === "Collection") return item.id === touringElectra ? ["Weekend trips", "Touring"] : ["Emergency response"];
  }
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
const tradeTerms = new Map([
  ["stage-van","plumber drain repair exterminator"],
  ["review-sprinter-2006","electrical contractor heating cooling air conditioning"],
  ["review-cars3-ford-f-150-raptor","landscaping landscaper gardener grounds crew mower trimmer"],
]);
const searchIndex = new WeakMap<VehicleEntry, string>();
function workshopTerms(item: VehicleEntry) {
  const cached = searchIndex.get(item);
  if (cached) return cached;
  const make = primarySection(item) === "cars" || item.id.startsWith("review-") || item.group === "Patrol"
    ? tags(item, "Make") : [];
  const role = lawClass(item);
  const services = item.access!=="trial" ? [] : item.id===valleyId ? valleyServices : workServices(item.id);
  const labels = indexTerms(classNameFor(item), fleetFamilyLabel(item.id) ?? "", buildLabel(item.id) ?? "",
    role ? "law " + role : "", patrolTerms(item), ...services.map(service=>service.label), ...make, ...tags(item, "Collection"));
  const trade = item.access==="trial" ? tradeTerms.get(item.id) : undefined;
  const terms = item.terms + " " + labels + (trade ? " " + indexTerms(trade) : "");
  searchIndex.set(item, terms);
  return terms;
}

export function workshopResults(entries: VehicleEntry[], category: WorkshopCategory, position: CatalogPosition,
  activeId?: string | null, favorites: readonly string[] = []) {
  const { query, mode, group, access } = position;
  // Filter exact saved builds before grouping. A favorite sibling can
  // represent the card even when the factory vehicle isn't favorited.
  const saved = position.favoritesOnly ? new Set(favorites) : null;
  const cards = (items: VehicleEntry[]) => groupFleet(items, activeId);
  const classify = (item: VehicleEntry) => category === "law" ? lawClass(item)! :
    category === "trucks" && workshopMetadata.has(item.id) && item.group === "Pickups" ? "Work pickups" : classNameFor(item);
  const labels = (item: VehicleEntry, facet: GroupMode) =>
    facet === "Class" ? [classify(item)] : tags(item, facet);
  const within = Object.entries(position.within ?? {}) as [GroupMode, string][];
  const section = entries.filter(item => (!saved || saved.has(favoriteVehicleId(item))) &&
    inSection(item, category) && within.every(([facet, value]) => labels(item, facet).includes(value)));
  // “Sierra” is already a GMC family. Match the Ford by full unit name
  // outside Law so a model search still opens the civilian GMC card.
  const modelSearch = category !== "law" && query.trim().toLowerCase() === "sierra";
  const matches = filterVehicles(section, "all", query, modelSearch ? undefined : workshopTerms);
  const values = new Map(section.map(item => [item, labels(item, mode)]));
  const options = [...new Set([...values.values()].flat())];
  if (mode === "Make") options.sort();
  const inGroup = (item: VehicleEntry, value: string) => !value || values.get(item)!.includes(value);
  const byAccess = matches.filter(item => !access || item.access === access);
  const byGroup = matches.filter(item => inGroup(item, group));
  const all = category === "cars" ? "All road vehicles" : "All vehicles";
  const option = (value: string, label: string, rows: VehicleEntry[]) => {
    const items = cards(rows);
    return { value, label, count: items.length, example: items[0] };
  };
  return {
    groups: ["", ...options].map(value =>
      option(value, value || all, byAccess.filter(item => inGroup(item, value)))),
    accessModes: [["", "All access"], ...Object.entries(ACCESS_LABELS)].map(([value, label]) =>
      option(value, label, byGroup.filter(item => !value || item.access === value))),
    // Filter first so a search or trial filter can still select an alternate build.
    results: cards(byGroup.filter(item => !access || item.access === access)),
  };
}
