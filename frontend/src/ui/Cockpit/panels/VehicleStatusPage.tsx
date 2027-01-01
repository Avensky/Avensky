import { linePressure } from "../../../vehicles/nitrousInventory.ts";
import { useShallow } from "zustand/react/shallow";
import { useCombatAllowed } from "../../../combat/combatCapability";
import { useMotionView } from "../../../store/session/networkViews";
import { ClusterFlags, clusterFlag } from "../../../store/telemetry/clusterMasks";
import { ResourceFlags } from "../../../store/telemetry/resourceMasks";
import { useVehicleTelemetryStore } from "../../../store/telemetry/vehicleTelemetryStore";
import { racingGaugeReadings } from "../../../vehicles/cockpit/racingGauges";
import { combatHealth } from "../../FuturisticHUD/resourceModel";
import "../worldCockpit.css";

const percent = (value: number | null) => value === null || !Number.isFinite(value) ? "—" : `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;

function TireReading({ end, temp, tread }: {
  end: "Front" | "Rear"; temp?: number | null; tread?: number | null;
}) {
  if (temp == null || tread == null) return null;
  const hot = temp >= 100;
  const worn = tread <= 20;
  return <div data-warning={hot || worn}>
    <dt>{end} tires</dt>
    <dd>{temp}°C <small>max</small></dd>
    <small>Min. tread {tread}%
      {hot && <><br />Ease off to cool.</>}
      {worn && <><br />Get full service.</>}
    </small>
  </div>;
}

/** Deliberately opened detail for the three physical pods. The HP source is
 * explicit: mechanical condition on unarmed roads, server combat HP in matches. */
export function VehicleStatusPage() {
  const data = useVehicleTelemetryStore(s => s.data);
  const armedRoom = useCombatAllowed();
  const health = useMotionView(useShallow(s => {
    const value = s.connected ? combatHealth(s.getMe()) : null;
    return { hp: value?.hp ?? null, max: value?.max ?? null };
  }));
  const readings = racingGaugeReadings(data, armedRoom,
    health.hp !== null && health.max !== null ? { hp: health.hp, max: health.max } : null);
  const live = readings.powered && data.signal === "live";
  const warnings = data.signal === "live" ? (data.clusterMask ?? 0) & data.config.clusterFields : 0;
  const frontDamage = clusterFlag(warnings, ClusterFlags.FRONT_SUSPENSION);
  const rearDamage = clusterFlag(warnings, ClusterFlags.REAR_SUSPENSION);
  const brakesHot = data.signal === "live" && Boolean(data.resourceMask & ResourceFlags.BRAKES_HOT);
  const swayBraking = data.signal === "live" && Boolean(data.resourceMask & ResourceFlags.TRAILER_SWAY_BRAKING);
  const temperature = readings.temperature === null ? "—" : `${Math.round(readings.temperature)}°C`;
  return <section className="cockpit-car-status" aria-labelledby="cockpit-car-status-title">
    <h2 id="cockpit-car-status-title">CAR</h2>
    <p>{data.signal !== "live" ? "Waiting for current vehicle readings." : !live ? "Switch the ignition on to read the instruments."
      : armedRoom ? "Combat health, resources and engine readings" : "Car health, nitrous and engine readings"}</p>
    <dl>
      <div><dt>NOS</dt><dd>{percent(readings.nos)}</dd><small>{readings.nos === null ? "Nitrous" : linePressure(readings.nos,readings.boostActive) + " PSI"} · {readings.boostActive ? "Active" : "Reserve"}</small></div>
      <div><dt>HP</dt><dd>{percent(readings.hp)}</dd><small>{armedRoom ? "Combat health" : "Mechanical car condition"}</small></div>
      <div><dt>ULT</dt><dd>{percent(readings.ult)}</dd><small>{armedRoom ? "Ultimate buildup" : "Unavailable in this room"}</small></div>
      <div data-warning={readings.temperature !== null && readings.temperature >= data.config.overheatC}><dt>Engine temperature</dt><dd>{temperature}</dd><small>Coolant temperature</small></div>
      {data.signal === "live" && <>
        <TireReading end="Front" temp={data.frontTireTempC} tread={data.frontTreadPct} />
        <TireReading end="Rear" temp={data.rearTireTempC} tread={data.rearTreadPct} />
      </>}
      {brakesHot && <div data-warning="true"><dt>Service brakes</dt><dd>Hot</dd><small>Allow extra stopping distance. Pull over to cool.</small></div>}
      {(frontDamage || rearDamage) && <div data-warning="true">
        <dt>Suspension damage</dt>
        <dd>{frontDamage && rearDamage ? "Front & rear" : frontDamage ? "Front" : "Rear"}</dd>
        <small>Get full service to repair the suspension.</small>
      </div>}
      {swayBraking && <div><dt>Trailer sway control</dt><dd>Braking</dd><small>Steadying the trailer with its wheel brakes.</small></div>}
      {armedRoom && <div><dt>Car condition</dt><dd>{percent(live ? data.conditionFraction : null)}</dd><small>Mechanical condition · separate from combat HP</small></div>}
    </dl>
  </section>;
}
