// Only the connection welcome carries factory specs. Room welcomes omit them.
export type GarageSpec = {
  drive: "FWD" | "RWD";
  diff: "auto4" | "open" | "lsd";
  at: boolean;
  mu: number;
  damping: number;
  sag: number;
  front: number;
  clearance: number;
  ratios?: number[];
  finalDrive?: number;
  radius?: number;
  stockWheelY?: number;
  shift?: number;
};
let specs = new Map<string, GarageSpec>();
const listeners = new Set<() => void>();
export function installGarageSpecs(value: unknown) {
  const next = new Map<string, GarageSpec>();
  if (value && typeof value === "object") {
    for (const [id, entry] of Object.entries(value)) {
      const s = entry as GarageSpec;
      if (s && (s.drive === "FWD" || s.drive === "RWD") &&
          ["auto4", "lsd", "open"].includes(s.diff) && typeof s.at === "boolean" &&
          [s.mu, s.damping, s.sag, s.front, s.clearance].every(n => Number.isFinite(n) && n > 0) &&
          s.front < 100) {
        const { ratios, finalDrive, radius, shift } = s;
        const valid = Array.isArray(ratios) && ratios.length === 6 &&
          [...ratios, finalDrive, radius, shift].every(n => typeof n === "number" && Number.isFinite(n) && n > 0);
        const spec = valid ? s : { ...s, ratios: undefined };
        const y = spec.stockWheelY;
        next.set(id, y === undefined || (Number.isFinite(y) && y < 0)
          ? spec : { ...spec, stockWheelY: undefined });
      }
    }
  }
  specs = next;
  listeners.forEach(listener => listener());
}
export const garageSpec = (id: string) => specs.get(id);
export function subscribeGarageSpecs(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
