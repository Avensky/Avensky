import { HULLS } from "../../vehicles/hullDimensions.ts";
import { vehicleSystems } from "../../vehicles/vehicleSystems.ts";

import { garageSpec } from "../../net/garageSpecs.ts";

// Legacy performance estimates for the offline preview. Connected road grip
// and damping come from the authoritative chassis, including inherited fields.
export type VehiclePerformanceSummary = {
  engine_force: number;
  max_speed: number; // m/s
  mu_base: number;
  brake_force: number;
  mass: number; // kg
  suspension_damping_ratio: number;
  cooling_multiplier?: number; // Radiator/charge-cooling capacity, relative to stock.
  angular_damping?: number;
};
type VehiclePhysics = Omit<VehiclePerformanceSummary, "mu_base" | "suspension_damping_ratio"> &
  Partial<Pick<VehiclePerformanceSummary, "mu_base" | "suspension_damping_ratio">>;
export const VEHICLE_PHYSICS_STOCK: Readonly<Record<string, VehiclePhysics>> = Object.freeze({
  ae86: { mass:950, engine_force:7800, brake_force:6500, max_speed:50 },
  gt86: { mass:1270, engine_force:9600, brake_force:7500, max_speed:55 },
  brz: { mass:1280, engine_force:10200, brake_force:7600, max_speed:62 },
  cx30: { mass:1510, engine_force:10080, brake_force:8600, max_speed:48 },
  mini: { mass:1180, engine_force:9360, brake_force:7500, max_speed:53 },
  fortuner: { mass:2100, engine_force:12960, brake_force:11300, max_speed:45 },
  landcruiser: { mass:2450, engine_force:14280, brake_force:12800, max_speed:43 },
  sierra: { mass:2650, engine_force:15720, brake_force:14100, max_speed:45 },
  camaro: { mass:1650, engine_force:13200, brake_force:9000, max_speed:65 },
  supra: { mass:1540, engine_force:12600, brake_force:8800, max_speed:69 },
  tank: { mass:40000, engine_force:200000, brake_force:240000, max_speed:30, mu_base:1.2, suspension_damping_ratio:1.1 },
  "hawaii-rescue": { mass:7000000, engine_force:5400000, brake_force:3600000, max_speed:16, mu_base:1.2, suspension_damping_ratio:1.1 },
  louisiana: { mass:48000000, engine_force:35000000, brake_force:22000000, max_speed:14, mu_base:1.2, suspension_damping_ratio:1.1 },
  enforcer: { mass:1270, engine_force:9600, brake_force:7500, max_speed:55 },
  interceptor: { mass:1270, engine_force:9600, brake_force:7500, max_speed:55 },
  skyline34: { mass:1270, engine_force:9600, brake_force:7500, max_speed:55 },
  timecar: { mass:1270, engine_force:9600, brake_force:7500, max_speed:55 },
  charger70: { mass:1650, engine_force:13200, brake_force:9000, max_speed:65 },
});

export const SUPERCAR_BENCHMARK = Object.freeze({
  engine_force: 13200,
  max_speed: 69,
  mass: 1540,
  mu_base: .95,
  brake_force: 9000,
  suspension_damping_ratio: 1.08,
});

export type PerformanceReadout = {
  key: keyof VehiclePerformanceSummary | "acceleration" | "quarter_mile" | "fuel_economy" | "hull_hp" | "length" | "beam";
  label: string;
  value: number;
  valueText: string;
  benchmarkText: string;
  ratio: number;
  grade: string;
};

export function getVehicleStockPerformance(vehicle: string, chassis = garageSpec(vehicle)): VehiclePerformanceSummary {
  const spec = VEHICLE_PHYSICS_STOCK[vehicle] ?? VEHICLE_PHYSICS_STOCK.gt86;
  return { ...spec, mu_base: chassis?.mu ?? spec.mu_base ?? 0.85,
    suspension_damping_ratio: chassis?.damping ?? spec.suspension_damping_ratio ?? 1,
    cooling_multiplier: vehicleSystems(vehicle) === "road" ? 1 : 16, angular_damping: HULLS[vehicle]?.angularDamping };
}

/** Vehicle classes have different fictional upgrade ceilings and max stages. */
export function getVehicleTuningLimits(vehicle: string) {
  if (vehicle === "tank") return { engine:1.25, speed:1.08, grip:1.12, brakes:1.2, suspension:1.18, weight:.92, maxStage:2, className:"HEAVY ARMOR" };
  if (vehicle === "hawaii-rescue" || vehicle === "louisiana") return { engine:1.15, speed:1.06, grip:1.08, brakes:1.15, suspension:1.12, weight:.96, maxStage:1, className:"MARINE" };
  if (["cx30","fortuner","landcruiser","sierra","enforcer","interceptor"].includes(vehicle)) return { engine:1.32, speed:1.12, grip:1.16, brakes:1.24, suspension:1.2, weight:.9, maxStage:2, className:"UTILITY" };
  return { engine:1.45, speed:1.2, grip:1.18, brakes:1.32, suspension:1.24, weight:.82, maxStage:3, className:"ROAD" };
}

const gradeFor = (ratio:number) => ratio >= 1 ? "S" : ratio >= .9 ? "A" : ratio >= .78 ? "B" : ratio >= .62 ? "C" : ratio >= .45 ? "D" : "E";
const clampRatio = (value:number) => Math.max(0, Math.min(1.25, value));
export function garageHeight(mm: number, unit: "kmh" | "mph") {
  return unit === "mph" ? `${(mm / 25.4).toFixed(2)} in` : `${mm} mm`;
}
const NEWTONS_PER_LBF = 4.4482216152605;
const POUNDS_PER_KG = 2.2046226218;
const WATTS_PER_HP = 745.699872;
const MPH_60_MS = 26.8224;
const KMH_100_MS = 27.7778;
const QUARTER_MILE_METERS = 402.336;
/** In-game comparison estimates until fuel burn is simulated per vehicle. */
const STOCK_MPG_ESTIMATE: Readonly<Record<string, number>> = Object.freeze({
  ae86:28, gt86:27, brz:25, camaro:20, supra:19, mini:30, cx30:29,
  fortuner:22, landcruiser:16, sierra:17, enforcer:19, interceptor:16,
  charger70:13, skyline34:20, timecar:18,
});
const number = (value:number, digits=0) => value.toLocaleString(undefined,{maximumFractionDigits:digits,minimumFractionDigits:digits});
function timeForDistance(distance:number, acceleration:number, topSpeed:number) {
  if (acceleration <= 0 || topSpeed <= 0) return 0;
  const timeToTop = topSpeed / acceleration;
  const distanceToTop = .5 * acceleration * timeToTop * timeToTop;
  return distance <= distanceToTop
    ? Math.sqrt(2 * distance / acceleration)
    : timeToTop + (distance - distanceToTop) / topSpeed;
}

/** Estimates follow the live stock physics profile and the chosen display units. */
export function getPerformanceReadouts(
  summary: VehiclePerformanceSummary,
  speedUnit: "kmh" | "mph" = "kmh",
  vehicle = "gt86",
): PerformanceReadout[] {
  const systems = vehicleSystems(vehicle);
  const stock = getVehicleStockPerformance(vehicle);
  const metric = speedUnit === "kmh";
  const pounds = `${number(summary.mass * POUNDS_PER_KG)} lbs`;
  const force = (newtons: number) => metric ? `${number(newtons / 1000, 1)} kN` : `${number(newtons / NEWTONS_PER_LBF)} lbf`;
  const hull = HULLS[vehicle];
  if (hull) {
    const rows: [PerformanceReadout["key"], string, number, string, number][] = [
      ["engine_force", "THRUST", summary.engine_force, metric ? `${number(summary.engine_force / 1e6, 1)} MN` : force(summary.engine_force), summary.engine_force / stock.engine_force],
      ["max_speed", "SPEED CAP", summary.max_speed, metric ? `${number(summary.max_speed * 1.943844, 1)} kn` : `${number(summary.max_speed * 2.2369362921, 1)} MPH`, summary.max_speed / stock.max_speed],
      ["mass", "DISPLACEMENT", summary.mass, metric ? `${number(summary.mass / 1000)} t` : pounds, summary.mass / stock.mass],
      ["hull_hp", "HULL", hull.hp, `${number(hull.hp)} HP`, 1],
      ["length", "LENGTH", hull.length, metric ? `${number(hull.length, 1)} m` : `${number(hull.length / 0.3048, 1)} ft`, 1],
      ["beam", "BEAM", hull.beam, metric ? `${number(hull.beam, 1)} m` : `${number(hull.beam / 0.3048, 1)} ft`, 1],
    ];
    return rows.map(([key, label, value, valueText, ratio]) => ({
      key, label, value, valueText, benchmarkText: "Stock hull", ratio: clampRatio(ratio), grade: gradeFor(ratio),
    }));
  }
  const shownSpeed = metric ? summary.max_speed * 3.6 : summary.max_speed * 2.2369362921;
  const targetSpeed = metric ? KMH_100_MS : MPH_60_MS;
  const targetLabel = metric ? "0–100 KM/H" : "0–60 MPH";
  const acceleration = Math.max(.1, Math.min(summary.engine_force / Math.max(1, summary.mass), summary.mu_base * 9.81));
  const accelerationTime = summary.max_speed >= targetSpeed ? targetSpeed / acceleration : 0;
  const quarterMile = timeForDistance(QUARTER_MILE_METERS, acceleration, summary.max_speed);
  const hpAt60 = summary.engine_force * Math.min(summary.max_speed, MPH_60_MS) / WATTS_PER_HP;
  const road = systems === "road";
  const benchmark = road ? SUPERCAR_BENCHMARK : stock;
  const mpg = STOCK_MPG_ESTIMATE[vehicle];
  const values: PerformanceReadout[] = [
    road ? { key:"engine_force", label:"POWER", value:hpAt60, valueText:`${number(hpAt60)} HP`, benchmarkText:"650 HP", ratio:hpAt60/650, grade:"" }
      : { key:"engine_force", label:"DRIVE FORCE", value:summary.engine_force, valueText:force(summary.engine_force), benchmarkText:"Stock", ratio:summary.engine_force/stock.engine_force, grade:"" },
    { key:"max_speed", label:"TOP SPEED", value:shownSpeed, valueText:`${number(shownSpeed)} ${metric?"km/h":"MPH"}`, benchmarkText:road?(metric?"248 km/h":"154 MPH"):"Stock", ratio:summary.max_speed/benchmark.max_speed, grade:"" },
    ...(road ? [
      { key:"acceleration" as const, label:targetLabel, value:accelerationTime, valueText:accelerationTime?`${number(accelerationTime,1)} s`:"—", benchmarkText:"3.5 s", ratio:accelerationTime?3.5/accelerationTime:0, grade:"" },
      { key:"quarter_mile" as const, label:"¼ MILE", value:quarterMile, valueText:`${number(quarterMile,1)} s`, benchmarkText:"11.0 s", ratio:11/quarterMile, grade:"" },
    ] : []),
    ...(mpg == null ? [] : [{ key:"fuel_economy" as const,label:"FUEL ECONOMY",value:mpg,valueText:`${mpg} MPG`,benchmarkText:"30 MPG",ratio:mpg/30,grade:"" }]),
    { key:"mass", label:"MASS", value:summary.mass, valueText:metric?`${number(summary.mass)} kg`:pounds, benchmarkText:metric?"1,540 kg":"3,395 lbs", ratio:SUPERCAR_BENCHMARK.mass/summary.mass, grade:"" },
    { key:"suspension_damping_ratio", label:"SUSPENSION", value:summary.suspension_damping_ratio, valueText:number(summary.suspension_damping_ratio,2), benchmarkText:"1.08", ratio:1-Math.min(1,Math.abs(summary.suspension_damping_ratio-SUPERCAR_BENCHMARK.suspension_damping_ratio)/1.08), grade:"" },
    { key:"mu_base", label:road?"BASE GRIP":"TRACK GRIP", value:summary.mu_base, valueText:`μ ${number(summary.mu_base,2)}`, benchmarkText:road?"μ 0.95":"Stock", ratio:summary.mu_base/benchmark.mu_base, grade:"" },
    { key:"brake_force", label:"BRAKES", value:summary.brake_force, valueText:force(summary.brake_force), benchmarkText:road?(metric?"9.0 kN":force(9000)):"Stock", ratio:summary.brake_force/benchmark.brake_force, grade:"" },
  ];
  return values.map((row) => ({ ...row, ratio:clampRatio(row.ratio), grade:gradeFor(clampRatio(row.ratio)) }));
}
