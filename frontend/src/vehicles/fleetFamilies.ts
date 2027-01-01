import { cityElectra, sheriffElectra } from "./electraFleet.ts";
// Group only the supplied, already authorized rows. A shared card never
// grants an unlock or implies that the shells have interchangeable mounts.
// First entry is the preferred build when present in the current world.
type Family = readonly [name: string, builds: readonly (readonly [id: string, label: string])[]];
// The street truck owns the save. The fitted rig still identifies its
// own body, wheel sockets, suspension profile and drive admission.
export const tacomaBase = "review-tacoma-single-cab";
export const tacomaTrophy = "review-tacoma-baja";
const tacomaSprint = "review-tacoma-baja-sprint";
export const tacomaConversions: readonly string[] = [tacomaBase, tacomaSprint, tacomaTrophy];
export function isTacomaConversion(id?: string | null) {
  return !!id && tacomaConversions.includes(id);
}
const families: readonly Family[] = [
  ["Electra Glide Police", [[sheriffElectra, "Sheriff"], [cityElectra, "City Police"]]],
  ["GMC Sierra", [
    ["sierra", "1500 AT4X"],
    ["review-sierra-2500-hd-double-cab", "2500 HD · Double Cab"],
  ]],
  // One card, distinct measured chassis. Never substitute the road pickup's
  // suspension or boarding identity for the No. 27 long-travel rig.
  ["Toyota Tacoma", [
    [tacomaBase, "Single Cab"],
    ["review-tacoma-trd-pro-2024", "TRD Pro"],
    [tacomaSprint, "Baja Sprint"],
    [tacomaTrophy, "Baja No. 27"],
    ["review-strand-rescue-08", "Strand Rescue 08"],
  ]],
  ["Mazda MX-5 Miata", [
    ["review-miata-mx5-base", "Base"],
    ["review-miata-mx5-mx5", "Modified"],
  ]],
  ["Tesla Model 3", [
    ["review-model-3-standard-source", "Standard"],
    ["review-model-3-realistic-graphics", "Performance"],
  ]],
  ["Kawasaki Ninja", [
    ["review-kawasaki-ninja-zx-6r", "ZX-6R"],
    ["review-kawasaki-ninja-cyberpunk", "Cyberpunk"],
  ]],
  ["W09 Recovery", [
    ["review-w09-wrecker", "Red Wrecker"],
    ["review-w09-trx-recovery", "TRX Recovery"],
  ]],
  ["Toyota AE86", [
    ["ae86", "Factory"],
    ["review-trueno-ae86-1985", "Trueno 1985"],
    ["review-trueno-ae86-project-d", "Mesa 86"],
    ["review-trueno-ae86-pandem-v1", "Pandem V1"],
  ]],
  ["Toyota GR86", [
    ["review-gr86-zn8-xeno-rz", "Xeno RZ"],
    ["review-gr86-zn8-xeno-wide", "Xeno widebody"],
    ["review-gr86-zn8-pandem-v1", "Pandem V1"],
  ]],
  ["Toyota Supra · JZA80", [
    ["stage-supra-1998", "1998"],
    ["review-supra-jza80-bomex", "Solana GT"],
    ["review-supra-jza80-versus", "Solana GT-S"],
    ["review-supra-jza80-varis", "Varis"],
  ]],
  ["Toyota GR Supra", [
    ["supra", "Factory"],
    ["review-gr-supra-a91-cf", "A91 CF"],
    ["review-gr-supra-lb-silhouette", "Solana Apex"],
  ]],
  ["Palomar R", [
    ["review-bmw-m3-e46-gtr-2005", "GTR"],
    ["review-bmw-m3-e46-m2-motoring", "M2 Motoring"],
  ]],
  ["Corvette Stingray", [
    ["review-corvette-stingray-c8-2019", "C8 Stingray"],
    ["review-corvette-stingray-harlows", "Torrey V8"],
  ]],
  ["Toyota Fortuner", [
    ["mechanic", "Factory"],
    ["review-fortuner-sigma4", "Sigma 4"],
  ]],
  ["Toyota Land Cruiser", [
    ["logistics", "Factory"],
    ["review-land-cruiser-lc300-vxr", "LC300 VXR"],
  ]],
  ["Jeep Wrangler", [
    ["review-wrangler-sport-s-1941-2025", "Sport S 1941"],
    ["review-wrangler-rubicon-4xe-2024", "Rubicon 4xe"],
    ["review-wrangler-adventure-rubicon", "Adventure Rubicon"],
  ]],
];
const byId = new Map<string, { head: string; name: string; label: string; rank: number }>();
for (const [name, builds] of families) {
  builds.forEach(([id, label], rank) => byId.set(id, {head: builds[0][0], name, label, rank}));
}
// The workshop identifies these heroes by role. Saved vehicles use the
// chassis ID. Both names refer to the same factory build, never a new row.
const buildId = (id: string) => id === "fortuner" ? "mechanic" : id === "landcruiser" ? "logistics" : id;
export const fleetFamilyId = (id: string) => byId.get(buildId(id))?.head ?? id;
export const fleetFamilyLabel = (id: string) => byId.get(buildId(id))?.name;
export const buildLabel = (id: string) => byId.get(buildId(id))?.label;
// The declared lineup is the same order in the card and its complete-build
// picker. Filtering cannot change the fallback to an arbitrary sibling.
const fleetBuildRank = (id: string) => byId.get(buildId(id))?.rank ?? 0;
export function compareFamilyBuilds(a: {id: string}, b: {id: string}) {
  return fleetBuildRank(a.id) - fleetBuildRank(b.id) ||
    Number(b.id === fleetFamilyId(b.id)) - Number(a.id === fleetFamilyId(a.id));
}

export function groupFleet<T extends {id: string}>(fleet: readonly T[], activeId?: string | null): T[] {
  const chosen = new Map<string, T>();
  for (const row of fleet) {
    const key = fleetFamilyId(row.id);
    const previous = chosen.get(key);
    if (!previous || row.id === activeId ||
        (previous.id !== activeId && compareFamilyBuilds(row, previous) < 0))
      chosen.set(key, row);
  }
  return [...chosen.values()];
}
