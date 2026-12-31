// A server-owned delivery retains the existing vehicle and never creates a second title.
export const deliveryModels: ReadonlyMap<string,string> = new Map([
  ["brz","BRZ"], ["review-tacoma-baja","Baja No. 27"], ["review-tacoma-single-cab","Single Cab"],
  ["review-tacoma-baja-sprint","Baja Sprint"], ["review-strand-rescue-08","Strand Rescue 08"],
]);
export type LongbedTrip = {
  vehicle: string; drop: [number,number,number]; yaw: number; grade?: number;
  elapsed_ms: number; duration_ms: number;
};
export function decodeLongbed(value: unknown): LongbedTrip | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const {vehicle,drop,yaw,grade,elapsed_ms,duration_ms}=value as LongbedTrip;
  if (!deliveryModels.has(vehicle) || !Array.isArray(drop) || drop.length!==3 ||
      !drop.every(v=>Number.isFinite(v)&&Math.abs(v)<1e6) || !Number.isFinite(yaw) ||
      (grade!==undefined&&(!Number.isFinite(grade)||Math.abs(grade)>1)) ||
      !Number.isFinite(duration_ms)||duration_ms<1000||duration_ms>60000||
      !Number.isFinite(elapsed_ms)||elapsed_ms<0||elapsed_ms>duration_ms) return;
  return {vehicle,drop,yaw,grade,elapsed_ms,duration_ms};
}
