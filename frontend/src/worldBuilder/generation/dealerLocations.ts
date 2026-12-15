import { retailSites, type RetailSite } from "./retailSites.ts";

export type DealerLocation = RetailSite & { bikes?: string; style: "brick" | "arcade" | "sport" | "timber" | "cycle" };
const shop = (id: string) => retailSites.find(site => site.id === id)!;
const mile = shop("mile");

// A compressed version of the National City auto row, outside the I-805 braid.
// Local +Z is the customer side. Five storefronts face west across the same lane.
export const dealerLocations: DealerLocation[] = [
  { ...mile, id: "fleet", name: "Pacific Truck Center", z: 212, color: "#426559", style: "timber",
    stock: ["sierra","landcruiser","fortuner","cx30"] },
  { ...mile, id: "classic", name: "National Classics", z: 280, color: "#9f5538", style: "brick",
    stock: ["charger70","camaro","ae86","mini"] },
  { ...mile, id: "cycle", name: "Harbor Motorcycles", z: 348, color: "#b44828", style: "cycle",
    bikes: "Harbor Motorcycles", stock: [] },
  { ...mile, id: "import", name: "Coastline Imports", z: 416, color: "#346890", style: "arcade",
    stock: ["supra","skyline34","brz","ae86"] },
  { ...mile, style: "timber" },
  { ...shop("convoy"), style: "brick", bikes: "Mesa Cycles" },
  { ...shop("miramar"), style: "sport" },
  { ...shop("friars"), style: "arcade" },
];

export const dealerId = (site: RetailSite) => "auto-row-" + site.id;
export const accessId = "auto-row-sweetwater-apron";
export const districtSite = (id: string) => dealerLocations.find(site => dealerId(site) === id);
