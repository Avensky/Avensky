// These road exteriors have embedded seed geometry and authored fleet LODs.
// Keep this small policy independent of the fleet loader and its geometry data.
const BROWSE_MODELS = new Set<string>([
  "ae86", "brz", "camaro", "supra", "mini", "sierra", "landcruiser", "fortuner",
  "cx30", "tank", "charger70", "skyline34", "timecar", "enforcer", "interceptor",
]);

export function hasVehicleBrowseModel(model: string) {
  return BROWSE_MODELS.has(model);
}
