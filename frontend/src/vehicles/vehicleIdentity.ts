const aliases: Record<string, string> = {
  "mini-cooper": "mini", "toyota-ae86": "ae86", "subaru-brz": "brz", frs: "brz", "fr-s": "brz", "scion-frs": "brz", "scion-fr-s": "brz", gt86: "brz", "toyota-gt86": "brz",
  "camaro-2017": "camaro", "supra-2020": "supra", "gr-supra": "supra", "toyota-supra": "supra", a90: "supra", "toyota-a90": "supra",
};

/** Network aliases identify the same authored model, including FR-S/GT86. */
export function canonicalVehicleId(vehicleId?: string | null) {
  const name = vehicleId?.trim().toLowerCase().replaceAll("_", "-") ?? "";
  return Object.hasOwn(aliases, name) ? aliases[name] : name;
}
