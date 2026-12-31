export const hoodShells = { factory:"Stock hood", cowl:"Raised cowl", power:"Power dome" };
export const hoodVents = { factory:"Stock vents", louvers:"Twin louvers", extractors:"Extractors" };
export type HoodOptions = {hoodShell?: keyof typeof hoodShells; hoodVents?: keyof typeof hoodVents};
export const hoodModels: readonly string[] = [
  "camaro", "brz", "ae86", "skyline34", "supra", "supra-1998",
  "cx30", "fortuner", "landcruiser", "sierra",
];
export const fitsHood = (model: string) => hoodModels.includes(model);
export function normalizeHood(style?: HoodOptions | null, model?: string): Required<HoodOptions> {
  const fit = model === undefined || fitsHood(model);
  const shell = style?.hoodShell, vents = style?.hoodVents;
  return {
    hoodShell: fit && (shell === "cowl" || shell === "power") ? shell : "factory",
    hoodVents: fit && (vents === "louvers" || vents === "extractors") ? vents : "factory",
  };
}
// Equipment fits the same measured hood surfaces used by the vent installer.
export const trailKits = { factory: "Stock", rally: "Rally", baja: "Baja" } as const;
export type TrailKit = keyof typeof trailKits;
export function trailFor(value: unknown, model?: string): TrailKit {
  return (model === undefined || fitsHood(model)) && (value === "rally" || value === "baja") ? value : "factory";
}
export const flapModels = ["brz","camaro","skyline34","ae86","sierra","fortuner","landcruiser","cx30"] as const;
export type FlapModel = typeof flapModels[number];
export const fitsFlaps = (vehicle: string): vehicle is FlapModel => (flapModels as readonly string[]).includes(vehicle);

export const whiteRally = {
  body:"#f6f5ef", skin:"factory", finish:"gloss", metallic:.12, wrap:"factory",
  hoodArt:"rally", trunkArt:"rally", hoodColor:"factory", trunkColor:"factory",
  hoodAccent:"#c51226", trunkAccent:"#c51226", hoodCrop:"factory", trunkCrop:"factory",
  roofColor:"factory", wrapCrop:"factory", mirrorCapsColor:"factory",
  leftDoorColor:"factory", rightDoorColor:"factory", frontBumperColor:"factory", rearBumperColor:"factory"
} as const;
