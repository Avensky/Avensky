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
          s.front < 100) next.set(id, s);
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
