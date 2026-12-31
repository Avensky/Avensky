export type BusSeat = [guest: string, slot: number, standing: boolean];
export const busId = "stage-city-bus";
export const busCapacity = 6;

type Carrier = { id?: unknown; vehicle_id?: unknown; bus_riders?: unknown };
export function validBusFields(entity: Carrier, guests: Set<string>): boolean {
  const riders = entity.bus_riders;
  if (riders === undefined) return true;
  if (entity.vehicle_id !== busId || !Array.isArray(riders) || riders.length > busCapacity) return false;
  let occupied = 0;
  for (const row of riders) {
    if (!Array.isArray(row) || row.length !== 3) return false;
    const [id, slot, standing] = row;
    if (typeof id !== "string" || !id.trim() || id.length > 256 || id === entity.id || guests.has(id) ||
        !Number.isInteger(slot) || slot < 0 || slot >= busCapacity || (occupied & (1 << slot)) ||
        typeof standing !== "boolean") return false;
    occupied |= 1 << slot;
    guests.add(id);
  }
  return true;
}

// Sparse metadata refers to the final, visibility-filtered rows. Never
// mutate a compact keyframe or carry a passenger into an empty bus.
export function unpackBus(timing: Record<string, unknown>, entities: Carrier[]) {
  const { bus_riders: rows, ...rest } = timing;
  if (!Array.isArray(rows) || rows.length > entities.length * busCapacity) throw Error("Invalid bus manifest");
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 4 || !Number.isSafeInteger(row[0]) ||
        row[0] < 0 || row[0] >= entities.length) throw Error("Invalid bus row");
    const bus = entities[row[0]];
    const seats = bus.bus_riders ??= [];
    if (!Array.isArray(seats) || seats.length >= busCapacity) throw Error("Invalid seats");
    seats.push(row.slice(1));
  }
  const guests = new Set<string>();
  if (!entities.every(entity => validBusFields(entity, guests))) throw Error("Invalid bus passenger");
  return rest;
}
