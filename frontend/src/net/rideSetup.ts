export const stockRide = { height: 0, spring: 0, compression: 0, rebound: 0, front: 0, rear: 0 } as const;
export type Ride = Record<keyof typeof stockRide, number>;
const entries = new Map<string, Ride>();
const listeners = new Set<() => void>();
const key = (vehicle: string) => "avensky.ride.v1." + vehicle;
const isStock = (ride: Ride) => Object.values(ride).every(value => value === 0);

export function rideFor(vehicle: string): Ride {
  const existing = entries.get(vehicle);
  if (existing) return existing;
  let ride: Ride = stockRide;
  try {
    const raw = JSON.parse(localStorage.getItem(key(vehicle)) ?? "null");
    if (raw && Object.keys(stockRide).every(k => Number.isInteger(raw[k]) && Math.abs(raw[k]) <= 2)
      && Object.keys(raw).length === Object.keys(stockRide).length) ride = raw;
  } catch { /* Private browsing or an older saved setup. */ }
  entries.set(vehicle, ride);
  return ride;
}

export function saveRide(vehicle: string, ride: Ride) {
  entries.set(vehicle, ride);
  try {
    if (isStock(ride)) localStorage.removeItem(key(vehicle));
    else localStorage.setItem(key(vehicle), JSON.stringify(ride));
  } catch { /* Keep this session usable without device storage. */ }
  listeners.forEach(listener => listener());
}

type Build = { stages: Record<string, number>; gearbox: "stock" | "sport" | "low" };
const builds = new Map<string, Build>();
const buildKey = (vehicle: string) => "avensky.build.v1." + vehicle;
export function buildFor(vehicle: string): Build {
  const cached = builds.get(vehicle);
  if (cached) return cached;
  let build: Build = { stages: {}, gearbox: "stock" };
  try {
    const raw = JSON.parse(localStorage.getItem(buildKey(vehicle)) ?? "null");
    if (raw && ["stock", "sport", "low"].includes(raw.gearbox) &&
      raw.stages && typeof raw.stages === "object" && !Array.isArray(raw.stages) &&
      Object.values(raw.stages).every(n => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 3))
      build = raw;
  } catch { /* Ignore damaged local data. */ }
  builds.set(vehicle, build);
  return build;
}

export function saveBuild(vehicle: string, patch: Partial<Build>) {
  const build = { ...buildFor(vehicle), ...patch };
  builds.set(vehicle, build);
  try { localStorage.setItem(buildKey(vehicle), JSON.stringify(build)); }
  catch { /* In-memory changes remain available. */ }
  listeners.forEach(listener => listener());
}

export function ridePayload(vehicle: string) {
  const ride = rideFor(vehicle);
  const { stages, gearbox } = buildFor(vehicle);
  const upgraded = Object.values(stages).some(n => n > 0);
  if (!upgraded && gearbox === "stock") return isStock(ride) ? {} : { ride };
  return { ride: { ...ride, ...(upgraded && { stages }), gearbox } };
}

export function subscribeRide(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
