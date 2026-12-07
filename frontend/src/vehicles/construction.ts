import { PlayerFlags } from "../store/input/protocol/inputMasks.ts";

export type ConstructionVehicle = "stage-forklift" | "stage-zbl-excavator";

export interface ConstructionView {
  cargo: { id: number; position: [number, number, number]; rotation: [number, number, number, number] }[];
  equipment: {
    vehicle: ConstructionVehicle;
    lift: number;
    boom: number;
    stick: number;
    bucket: number;
    loaded: boolean;
    status: string;
  } | null;
}

export const equipmentBindings = [
  { code: "KeyI", key: "I", flag: PlayerFlags.EQUIPMENT_RAISE, forklift: "Raise forks", excavator: "Raise boom" },
  { code: "KeyK", key: "K", flag: PlayerFlags.EQUIPMENT_LOWER, forklift: "Lower forks", excavator: "Lower boom" },
  { code: "KeyU", key: "U", flag: PlayerFlags.STICK_IN, excavator: "Retract stick" },
  { code: "KeyJ", key: "J", flag: PlayerFlags.STICK_OUT, excavator: "Extend stick" },
  { code: "BracketLeft", key: "[", flag: PlayerFlags.BUCKET_CURL, excavator: "Curl bucket" },
  { code: "BracketRight", key: "]", flag: PlayerFlags.BUCKET_DUMP, excavator: "Dump bucket" },
  { code: "KeyO", key: "O", flag: PlayerFlags.CARGO_GRIP, forklift: "Grip pallet" },
] as const;

export function constructionActions(vehicle: ConstructionVehicle) {
  return equipmentBindings.flatMap(binding => {
    const label = vehicle === "stage-forklift"
      ? ("forklift" in binding ? binding.forklift : undefined)
      : ("excavator" in binding ? binding.excavator : undefined);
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

export function isConstructionView(value: unknown): value is ConstructionView {
  if (!record(value) || !Array.isArray(value.cargo) || value.cargo.length > 12) return false;
  const ids = new Set<number>();
  for (const piece of value.cargo) {
    if (!record(piece) || typeof piece.id !== "number" || !Number.isSafeInteger(piece.id) ||
        piece.id < 0 || ids.has(piece.id) || !vector(piece.position, 3) || !vector(piece.rotation, 4)) return false;
    ids.add(piece.id);
  }
  const tool = value.equipment;
  return tool === null || (record(tool) && (tool.vehicle === "stage-forklift" || tool.vehicle === "stage-zbl-excavator")
    && [tool.lift, tool.boom, tool.stick, tool.bucket].every(x => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= 2)
    && typeof tool.loaded === "boolean" && typeof tool.status === "string" && tool.status.length <= 160);
}

