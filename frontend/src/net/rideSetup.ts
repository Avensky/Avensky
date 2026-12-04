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

export function ridePayload(vehicle: string) {
  const ride = rideFor(vehicle);
  return isStock(ride) ? {} : { ride };
}

export function subscribeRide(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
