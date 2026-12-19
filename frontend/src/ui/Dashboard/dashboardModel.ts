import { ResourceFlags } from "../../store/telemetry/resourceMasks";
import { ClusterFlags } from "../../store/telemetry/clusterMasks";
import { engineDisplayState } from "../engineDisplayState";
import type { VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";

/** Preferences own the user's gain; confirmed display power owns automatic
 * dimming. High contrast bypasses automatic dimming but honors manual choice. */
export function instrumentBrightness(
  level: number,
  powered: boolean,
  highContrast: boolean,
) {
  const gain = Number.isFinite(level) ? Math.max(0.1, Math.min(1, level)) : 1;
  return gain * (powered || highContrast ? 1 : 0.42);
}

export type DisplayPower =
  "off" | "on" | "cranking" | "running" | "unavailable";
export function displayPower(
  data: Pick<VehicleTelemetry, "signal" | "engineOn" | "resourceMask"> &
    Partial<Pick<VehicleTelemetry, "cabinMask" | "instrumentPower">>,
): DisplayPower {
  if (data.signal === 'stale' && data.instrumentPower !== undefined) return data.instrumentPower;
  const state = engineDisplayState(data);
  if (state !== "off") return state;
  if (
    !data.engineOn &&
    data.cabinMask !== null &&
    data.cabinMask !== undefined &&
    data.cabinMask & (1 << 14) &&
    ((data.cabinMask >>> 10) & 3) === 2
  )
    return "on";
  return "off";
}

// Match the bands printed on the dial. Vehicle warnings take precedence.
export const RESERVE = 1 / 8, COLD_BAND = .16;
export const GaugeAlert = { reserve: 1, cold: 2, hot: 4 } as const;
export function gaugeAlerts(fuel: number | null, temp: number | null, min: number, heat: number, critical: number,
  flags: number, resources: number) {
  const low = (flags & ClusterFlags.LOW_FUEL) || (resources & (ResourceFlags.LOW_FUEL | ResourceFlags.STARVED))
    || (fuel !== null && fuel <= RESERVE);
  const hot = (resources & (ResourceFlags.HOT | ResourceFlags.HEAT_LOCK)) || (temp !== null && Number.isFinite(temp) && temp >= heat - 5);
  const cold = temp !== null && Number.isFinite(temp) && temp <= min + COLD_BAND * (critical - min);
  return (low ? GaugeAlert.reserve : 0) | (hot ? GaugeAlert.hot : cold ? GaugeAlert.cold : 0);
}
