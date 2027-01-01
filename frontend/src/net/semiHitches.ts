// Tractor-local metres. Both registered fifth wheels sit above the drive
// axle. Keep the trailer stream separate from Sierra's optional tow deck.
export const fifthWheelHeight = 1.2;
export function fifthWheelZ(id: unknown) {
  if (id === "stage-heavy-truck-01") return 1.7897;
  if (id === "stage-semi-truck-white-trailer") return 2.827;
}

const limits = [65, 18, 8];
export function semiAngles(value: unknown): value is [number, number, number] {
  return Array.isArray(value) && value.length === 3 && limits.every((limit, i) =>
    Number.isFinite(value[i]) && Math.abs(value[i]) <= limit + .001);
}

export function unpackSemiHitches(table: unknown, entities: Record<string, unknown>[]) {
  if (!Array.isArray(table) || table.length > entities.length) return false;
  for (const row of table) {
    if (!Array.isArray(row) || row.length !== 2) return false;
    const [i, angles] = row;
    if (!Number.isSafeInteger(i) || i < 0 || i >= entities.length || !semiAngles(angles)) return false;
    const truck = entities[i];
    if (fifthWheelZ(truck.vehicle_id) === undefined || truck.trailer !== undefined) return false;
    truck.trailer = angles;
  }
  return true;
}

export function unpackSemiStates(table: unknown, entities: Record<string, unknown>[]) {
  if (!Array.isArray(table) || table.length > entities.length) return false;
  for (const row of table) {
    if (!Array.isArray(row) || row.length !== 3) return false;
    const [i, parked, load] = row;
    if (!Number.isSafeInteger(i) || i < 0 || i >= entities.length) return false;
    const truck = entities[i];
    if (fifthWheelZ(truck.vehicle_id) === undefined || truck.parked_semi !== undefined ||
        truck.semi_load !== undefined || (load !== null && !["front", "center", "rear"].includes(load))) return false;
    if (parked !== null) {
      if (truck.trailer !== undefined || !Array.isArray(parked) || parked.length !== 7 ||
          !parked.every(Number.isFinite) || Math.abs(Math.hypot(...parked.slice(3)) - 1) > .001) return false;
      truck.parked_semi = parked;
    } else if (!semiAngles(truck.trailer) || load === null) return false;
    if (load !== null) truck.semi_load = load;
  }
  return true;
}
