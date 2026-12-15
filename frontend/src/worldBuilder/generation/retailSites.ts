import type { VehicleAssetId } from "../vehicles/vehicleCatalog.ts";

// Approximate centers in binational_practice, X east and Z south. The
// presentation layer can pan here without inventing a routable road stop.
export type RetailSite = {
  id: string; name: string; area: string; x: number; z: number;
  width: number; depth: number; yaw: number; color: string;
  stock: readonly VehicleAssetId[];
};

export const retailSites: RetailSite[] = [
  { id: "sd-chula-vista-center", name: "Chula Vista Center", area: "H Street · Bayfront Cinema",
    x: 754.3774, z: 1465.2333, width: 114, depth: 140, yaw: 164.47, color: "#b95237", stock: [] },
  { id: "convoy", name: "Convoy Motor Works", area: "Kearny Mesa · tuners",
    x: 110, z: -1536, width: 60, depth: 48, yaw: 0, color: "#297a75",
    stock: ["brz", "mini", "ae86", "skyline34"] },
  { id: "miramar", name: "Miramar Performance", area: "Miramar Road · performance",
    x: 394, z: -2466, width: 60, depth: 48, yaw: 0, color: "#cc493b",
    stock: ["supra", "camaro", "brz", "skyline34"] },
  { id: "friars", name: "Valley Touring", area: "Mission Valley · grand touring",
    x: -30, z: -746, width: 60, depth: 48, yaw: 0, color: "#5b6197",
    stock: ["camaro", "cx30", "mini", "charger70"] },
  { id: "mile", name: "South Bay Motors", area: "National City · Mile of Cars",
    x: 590, z: 484, width: 60, depth: 48, yaw: -90, color: "#a96a34",
    stock: ["landcruiser", "fortuner", "cx30", "charger70"] },
];
