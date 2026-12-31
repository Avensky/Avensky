import { RoadsideControls } from "./RoadsideControls";
import { HydraulicControls } from "./HydraulicControls";
import { TrailControls } from "./TrailControls";
import { setTransmissionMode, stepManualGear, supportsManualTransmission } from "../../controls/drivetrainActions";
import { useInputStore } from "../../store/input/inputStore";
import { cockpitCommandPending } from "../../store/input/protocol/cockpitMasks";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useVehicleTelemetryStore } from "../../store/telemetry/vehicleTelemetryStore";
import { DriveAssists, AssistPreferences } from "./DriveAssists";
import { GearSelector, HandbrakeLever } from "./MechanicalControls";
import { useCockpitState } from "./useCockpitState";
import { DriftBrakeLever, ParkingAppearance } from "./mechanical/index";

function TransmissionMode() {
  const state = useCockpitState();
  const vehicle = useVehicleTelemetryStore(s => s.data.vehicleId);
  if (!supportsManualTransmission(vehicle)) return null;
  const parked = state.current.gear === 8;
  const automatic = state.confirmed.automatic;
  const switching = state.current.automatic !== automatic;
  return <fieldset className="transmission-mode" aria-busy={switching}>
    <legend>Transmission</legend>
    <div className="cockpit-segments">
      <button type="button" aria-label="Automatic transmission" aria-pressed={automatic}
        disabled={!state.drivetrain || switching} onClick={() => setTransmissionMode("automatic")}>Automatic</button>
      <button type="button" aria-label="Manual transmission" aria-pressed={!automatic}
        disabled={!state.drivetrain || switching || parked} onClick={() => setTransmissionMode("manual")}>Manual</button>
    </div>
    <small role="status">{!state.drivetrain ? "Waiting for vehicle controls" : switching ? "Switching transmission…"
      : parked ? "Leave Park to select Manual." : automatic ? "The car shifts for you."
        : "Clutch assist on · Tap − / + or use Page Down / Page Up"}</small>
  </fieldset>;
}

export function DriveGearControl({ dock = false }: { dock?: boolean } = {}) {
  const gearCount=useVehicleTelemetryStore(s=>s.data.config.forwardGears);
  const state = useCockpitState(),
    automaticLayout = usePreferencesStore((s) => s.shiftLayout === "automatic");
  const vehicle = useVehicleTelemetryStore(s => s.data.vehicleId);
  const manual = state.drivetrain && supportsManualTransmission(vehicle) && !state.confirmed.automatic;
  const request = useInputStore((s) => s.input.cockpit_mask),
    confirmed = useVehicleTelemetryStore((s) => s.data.cockpitMask);
  const pending = cockpitCommandPending(request, confirmed, 2, 11),
    selector = pending ? state.current.gear : state.confirmed.gear;
  const selected =
    pending || selector === 0 || selector >= 7
      ? selector
      : state.actualGear === -1
        ? 7
        : (state.actualGear ?? selector);
  if (dock && manual) {
    const label = selected === 7 ? "R" : selected === 0 ? "N" : "M" + selected;
    return <section className="manual-paddles" aria-label="Manual shifter" aria-busy={pending}>
      <button type="button" aria-label="Shift down" disabled={selected === 7} onClick={() => stepManualGear(-1)}>−</button>
      <button type="button" aria-label="Shift up" disabled={selected === gearCount} onClick={() => stepManualGear(1)}>+</button>
      <output aria-label="Selected gear">{label}</output>
    </section>;
  }
  return (
    <GearSelector
      gearCount={gearCount}
      automatic={automaticLayout && !manual}
      manualMode={manual}
      gear={selected}
      disabled={!state.drivetrain}
      pending={pending}
    />
  );
}
/** HUD and cockpit use one progressive cable latch. The requested fraction is
 * shown while pending; Rust confirms it independently of the current gear. */
export function ParkingBrakeControl({ drift = false }: { drift?: boolean }) {
  const state = useCockpitState();
  const request = useInputStore((s) => s.input.cockpit_mask),
    confirmed = useVehicleTelemetryStore((s) => s.data.cockpitMask);
  const Lever = drift ? DriftBrakeLever : HandbrakeLever;
  return (
    <Lever
      strength={state.current.parkingStrength}
      fraction={state.parkingFraction}
      precise={state.progressive}
      disabled={!state.supported}
      pending={cockpitCommandPending(request, confirmed, 3)}
    />
  );
}
export function DriveControls({ compact = false }: { compact?: boolean }) {
  return (
    <section className="cockpit-drive-controls">
      {!compact && <TransmissionMode />}
      {!compact && <TrailControls />}
      {!compact && <HydraulicControls />}
      {!compact && <RoadsideControls />}
      <div className="transmission-console" data-compact={compact}>
        <ParkingBrakeControl />
        <DriveGearControl />
        <DriveAssists compact={compact} />
      </div>
      {!compact && <ParkingAppearance />}
      {!compact && <AssistPreferences />}
    </section>
  );
}
