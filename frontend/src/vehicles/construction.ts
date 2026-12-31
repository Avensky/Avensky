import { PlayerFlags } from "../store/input/protocol/inputMasks.ts";
import layout from "../../../avenlab-server/src/assets/staging-earthworks.json" with { type: "json" };

export const HAUL_TRUCK = "stage-tatra-815";

export interface EarthworksView {
  heights: number[];
  revision: number;
  truckLoad: number;
  truckCapacity: number;
  spills: { x: number; z: number; y?: number; volume: number }[];
  falling: { origin: [number, number, number]; height: number; volume: number } | null;
  haul?: {
    driving: boolean;
    bedAngle: number;
    inBay: boolean;
    delivered: number;
    bay?: "main" | "bulk";
    payableLiters?: number;
    paymentPending?: boolean;
  };
}

export type ConstructionVehicle = "stage-forklift" | "stage-zbl-excavator" | typeof HAUL_TRUCK;

export function activeConstructionVehicle(
  equipment: ConstructionView["equipment"] | undefined,
  player: string | null | undefined,
  vehicle: string | null | undefined,
) {
  if (equipment && equipment.vehicle === vehicle && (!equipment.player || equipment.player === player)) {
    return equipment.vehicle;
  }
}

export interface ConstructionView {
  cargo: { id: number; position: [number, number, number]; rotation: [number, number, number, number] }[];
  equipment: {
    vehicle: ConstructionVehicle;
    player?: string;
    lift: number;
    boom: number;
    stick: number;
    bucket: number;
    swing?: number;
    bucketSoil?: number;
    dumpAligned?: boolean;
    loaded: boolean;
    status: string;
  } | null;
  earthworks?: EarthworksView;
}

export const equipmentBindings = [
  { code: "KeyI", key: "I", flag: PlayerFlags.EQUIPMENT_RAISE, forklift: "Raise forks", excavator: "Raise boom", truck: "Raise dump bed" },
  { code: "KeyK", key: "K", flag: PlayerFlags.EQUIPMENT_LOWER, forklift: "Lower forks", excavator: "Lower boom", truck: "Lower dump bed" },
  { code: "KeyU", key: "U", flag: PlayerFlags.STICK_IN, excavator: "Retract stick" },
  { code: "KeyJ", key: "J", flag: PlayerFlags.STICK_OUT, excavator: "Extend stick" },
  { code: "BracketLeft", key: "[", flag: PlayerFlags.BUCKET_CURL, excavator: "Curl bucket" },
  { code: "BracketRight", key: "]", flag: PlayerFlags.BUCKET_DUMP, excavator: "Dump bucket" },
  { code: "Comma", key: ",", flag: PlayerFlags.SWING_LEFT, excavator: "Swing left" },
  { code: "Period", key: ".", flag: PlayerFlags.SWING_RIGHT, excavator: "Swing right" },
  { code: "KeyO", key: "O", flag: PlayerFlags.CARGO_GRIP, forklift: "Grip pallet" },
] as const;

export function constructionActions(vehicle: ConstructionVehicle) {
  return equipmentBindings.flatMap(binding => {
    const tool = vehicle === HAUL_TRUCK ? "truck" : vehicle === "stage-forklift" ? "forklift" : "excavator";
    const label = (binding as Partial<Record<typeof tool, string>>)[tool];
    return label ? [{ ...binding, label }] : [];
  });
}

export function equipmentBinding(vehicle: ConstructionVehicle | undefined, code: string) {
  return vehicle ? constructionActions(vehicle).find(binding => binding.code === code) : undefined;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function vector(value: unknown, size: number) {
  return Array.isArray(value) && value.length === size && value.every(Number.isFinite);
}

function amount(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max;
}

function isHaul(value: unknown) {
  return record(value) && typeof value.driving === "boolean" && typeof value.inBay === "boolean" &&
    amount(value.bedAngle, 0.8) && amount(value.delivered, 100000) &&
    (value.bay === undefined || value.bay === "main" || value.bay === "bulk") &&
    (value.payableLiters === undefined || (amount(value.payableLiters, 20000) && Number.isInteger(value.payableLiters))) &&
    (value.paymentPending === undefined || typeof value.paymentPending === "boolean");
}

function isEarthworks(value: unknown): value is EarthworksView {
  if (!record(value) || !Array.isArray(value.heights) || value.heights.length !== layout.pile.grid ** 2 ||
      !value.heights.every(height => amount(height, 20000) && Number.isInteger(height)) ||
      !amount(value.revision, 0xffffffff) || !Number.isInteger(value.revision) ||
      !amount(value.truckCapacity, 20) || !amount(value.truckLoad, value.truckCapacity) ||
      !Array.isArray(value.spills) || value.spills.length > 16 ||
      (value.haul !== undefined && !isHaul(value.haul))) return false;
  if (!value.spills.every(spill => record(spill) && Number.isFinite(spill.x) && Number.isFinite(spill.z)
      && (spill.y === undefined || Number.isFinite(spill.y))
      && amount(spill.volume, 100000))) return false;
  const drop = value.falling;
  return drop === null || (record(drop) && vector(drop.origin, 3) && Number.isFinite(drop.height)
    && amount(drop.volume, 20));
}

export function isConstructionView(value: unknown): value is ConstructionView {
  if (!record(value) || !Array.isArray(value.cargo) || value.cargo.length > 12) return false;
  if (value.earthworks !== undefined && !isEarthworks(value.earthworks)) return false;
  const ids = new Set<number>();
  for (const piece of value.cargo) {
    if (!record(piece) || typeof piece.id !== "number" || !Number.isSafeInteger(piece.id) ||
        piece.id < 0 || ids.has(piece.id) || !vector(piece.position, 3) || !vector(piece.rotation, 4)) return false;
    ids.add(piece.id);
  }
  const tool = value.equipment;
  return tool === null || (record(tool) && (tool.vehicle === "stage-forklift" || tool.vehicle === "stage-zbl-excavator" || tool.vehicle === HAUL_TRUCK)
    && (tool.player === undefined || (typeof tool.player === "string" && tool.player.length <= 128))
    && [tool.lift, tool.boom, tool.stick, tool.bucket].every(x => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= 2)
    && (tool.swing === undefined || (typeof tool.swing === "number" && amount(Math.abs(tool.swing), 1.36)))
    && (tool.bucketSoil === undefined || amount(tool.bucketSoil, 0.56))
    && (tool.dumpAligned === undefined || typeof tool.dumpAligned === "boolean")
    && typeof tool.loaded === "boolean" && typeof tool.status === "string" && tool.status.length <= 160);
}

