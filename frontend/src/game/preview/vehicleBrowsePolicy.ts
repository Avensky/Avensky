// These road exteriors have embedded seed geometry and authored fleet LODs.
// Keep this small policy independent of the fleet loader and its geometry data.
const BROWSE_MODELS = new Set<string>([
  "ae86", "brz", "camaro", "supra", "mini", "sierra", "landcruiser", "fortuner",
  "cx30", "tank", "charger70", "skyline34", "timecar", "enforcer", "interceptor",
]);

export function hasVehicleBrowseModel(model: string) {
  return BROWSE_MODELS.has(model);
}

// Remember a path only after the full GLTF and the parked car have committed.
// Retain no scene, appearance, GPU resource or character across screens.
let parkedDetail: string | undefined;
export function noteParkedDetail(path: string) { parkedDetail = path; }
export function isParkedDetail(path: string) { return parkedDetail === path; }
export function forgetParkedDetail(path: string) {
  if (parkedDetail === path) parkedDetail = undefined;
}
