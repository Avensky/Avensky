import { useHeroLoadouts } from "../cosmetics/heroLoadouts.ts";
import { wingGain } from "../cosmetics/sharedUpgrades.ts";
import { installedNitrous } from "../../game/heroes/cabinLayout.ts";
import catalog from "../../../../avenlab-server/src/assets/vehicle-mods.json" with { type: "json" };
import { buildFor, saveBuild } from "../../net/rideSetup.ts";
import { garageSpec } from "../../net/garageSpecs.ts";
import {
  getPerformanceReadouts,
  getVehicleStockPerformance,
  getVehicleTuningLimits,
} from "../../game/heroes/vehiclePerformance.ts";
import { vehicleSystems } from "../vehicleSystems.ts";

export const kits = {
  factory: { name: "Factory", note: "Keep the original induction system." },
  single: { name: "Single turbo", note: "One large compressor with a cross-bay charge pipe." },
  twin: { name: "Twin turbo", note: "Two compact compressors with paired charge pipes." },
  blower: { name: "Supercharger", note: "A belt-driven blower with a ribbed housing." },
} as const;
export type Kit = keyof typeof kits;
export const engineParts = ["turbo", "intake", "exhaust", "intercooler", "radiator", "nitrous"] as const;
export type EnginePart = (typeof engineParts)[number];
export type Setup = { kit: Kit; stages: Record<string, number> };
export function installedEngine(vehicle: string, build = buildFor(vehicle)): Setup {
  const { stages, induction } = build;
  return {
    kit: !stages.turbo ? "factory" : induction === "twin" || induction === "blower" ? induction : "single",
    stages,
  };
}
export function chooseKit(setup: Setup, kit: Kit): Setup {
  return { kit, stages: { ...setup.stages, turbo: kit === "factory" ? 0 : setup.stages.turbo || 1 } };
}
export function editPart(vehicle: string, setup: Setup, part: EnginePart, n: number): Setup {
  if (
    !engineParts.includes(part) ||
    !Number.isInteger(n) ||
    n < 0 ||
    n > getVehicleTuningLimits(vehicle).maxStage
  )
    throw Error("Invalid upgrade stage");
  const kit = part !== "turbo" ? setup.kit : !n ? "factory" : setup.kit === "factory" ? "single" : setup.kit;
  return { kit, stages: { ...setup.stages, [part]: n } };
}
export function sameEngine(a: Setup, b: Setup) {
  return a.kit === b.kit && engineParts.every((p) => (a.stages[p] ?? 0) === (b.stages[p] ?? 0));
}
// Only existing catalog IDs enter the drive payload. The local visual choice is saved alongside the stages.
export function installEngine(vehicle: string, setup: Setup) {
  const stages = { ...buildFor(vehicle).stages };
  const max = getVehicleTuningLimits(vehicle).maxStage;
  if (
    vehicleSystems(vehicle) !== "road" ||
    !Object.hasOwn(kits, setup.kit) ||
    Boolean(setup.stages.turbo) === (setup.kit === "factory")
  )
    throw Error("Invalid engine setup");
  for (const id of engineParts) {
    const n = setup.stages[id] ?? 0;
    if (!Number.isInteger(n) || n < 0 || n > max) throw Error("Invalid upgrade stage");
    if (n) stages[id] = n;
    else delete stages[id];
  }
  const persisted = saveBuild(vehicle, { stages, induction: setup.kit });
  return { stages, persisted };
}

// The Engine tab and the original Performance menu share one projection and the same limits.
export function projectBuild(
  vehicle: string,
  build: Record<string, number>,
  gearbox = buildFor(vehicle).gearbox,
  spec = garageSpec(vehicle),
  spoiler: import("../cosmetics/bodyKits.ts").KitStyle = useHeroLoadouts.getState().loadouts[vehicle]?.spoiler ?? "factory",
) {
  const limits = getVehicleTuningLimits(vehicle),
    stock = getVehicleStockPerformance(vehicle, spec);
  const systems = vehicleSystems(vehicle);
  const effects: Record<string, number> = {};
  for (const [id, part] of Object.entries(catalog)) {
    if (!part.systems.includes(systems) || (id === "nitrous" && !installedNitrous(vehicle))) continue;
    const n = Math.max(0, Math.min(limits.maxStage, build[id] ?? 0));
    for (const [stat, amount] of Object.entries(part.effects))
      effects[stat] = (effects[stat] ?? 1) + amount * n;
  }
  effects.max_speed = (effects.max_speed ?? 1) + wingGain(vehicle,spoiler);
  const cap = (key: string, limit: number) => Math.min(limit, effects[key] ?? 1);
  return {
    engine_force: stock.engine_force * cap("engine_force", limits.engine),
    max_speed: (stock.max_speed * cap("max_speed", limits.speed)) / (gearbox === "low" ? 1.8 : 1),
    mu_base: stock.mu_base * (spec ? (effects.mu_base ?? 1) : cap("mu_base", limits.grip)),
    brake_force: stock.brake_force * cap("brake_force", limits.brakes),
    suspension_damping_ratio:
      stock.suspension_damping_ratio * cap("suspension_damping_ratio", limits.suspension),
    mass: stock.mass * Math.max(limits.weight, effects.mass ?? 1),
    cooling_multiplier:
      (stock.cooling_multiplier ?? 1) * cap("cooling_multiplier", 1 + limits.maxStage * 0.1),
    angular_damping:
      stock.angular_damping === undefined
        ? undefined
        : stock.angular_damping * (effects.angular_damping ?? 1),
  };
}
export function engineStats(vehicle: string, setup: Setup) {
  const summary = projectBuild(vehicle, setup.stages);
  const rows = getPerformanceReadouts(summary, "mph", vehicle);
  const read = (key: string) => rows.find((r) => r.key === key)?.valueText ?? "—";
  const gain = summary.engine_force / getVehicleStockPerformance(vehicle).engine_force;
  return {
    power: read("engine_force"),
    acceleration: read("acceleration"),
    speed: read("max_speed"),
    gain: Math.round(1000 * (gain - 1)) / 10,
    capped: gain >= getVehicleTuningLimits(vehicle).engine - 1e-6,
    cooling: Math.round(100 * (summary.cooling_multiplier - 1)),
  };
}
