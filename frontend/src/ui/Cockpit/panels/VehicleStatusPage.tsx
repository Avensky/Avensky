import { useCombatAllowed } from "../../../combat/combatCapability";
import { useVehicleTelemetryStore } from "../../../store/telemetry/vehicleTelemetryStore";
import { displayPower } from "../../Dashboard/dashboardModel";
import "../worldCockpit.css";

const percent = (value: number | null) => value === null || !Number.isFinite(value) ? "—" : `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;

/** Readable detail for the flush gauges. These are authoritative telemetry
 * values; the condition reading never substitutes for competitive combat HP. */
export function VehicleStatusPage() {
  const data = useVehicleTelemetryStore(s => s.data);
  const armedRoom = useCombatAllowed();
  const power = displayPower(data);
  const live = data.signal === "live" && (power === "on" || power === "cranking" || power === "running");
  const temperature = live && data.tempC !== null && Number.isFinite(data.tempC) ? `${Math.round(data.tempC)}°C` : "—";
  return <section className="cockpit-car-status" aria-labelledby="cockpit-car-status-title">
    <h2 id="cockpit-car-status-title">CAR</h2>
    <p>{data.signal !== "live" ? "Waiting for current vehicle readings." : !live ? "Switch the ignition on to read the instruments." : "Mechanical condition and engine readings"}</p>
    <dl>
      <div><dt>Car condition</dt><dd>{percent(live ? data.conditionFraction : null)}</dd><small>Mechanical condition</small></div>
      <div data-warning={live && data.tempC !== null && data.tempC >= data.config.overheatC}><dt>Engine temperature</dt><dd>{temperature}</dd><small>Coolant temperature</small></div>
      <div><dt>Nitrous</dt><dd>{percent(live ? data.boostFraction : null)}</dd><small>{live && data.boostActive ? "Active" : "Reserve"}</small></div>
      {armedRoom && <div><dt>Special</dt><dd>{percent(live ? data.ultimateFraction : null)}</dd><small>Charge</small></div>}
    </dl>
  </section>;
}
