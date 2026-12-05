import { useShallow } from "zustand/react/shallow";
import { unpackCockpit } from "../../../store/input/protocol/cockpitMasks";
import { useVehicleTelemetryStore } from "../../../store/telemetry/vehicleTelemetryStore";
import { displayPower } from "../../Dashboard/dashboardModel";
import { MPH_TO_KPH } from "../../Dashboard/gaugeGeometry";
import { usePreferencesStore } from "../../../store/preferences/index";
import Dashboard from "../../Dashboard/Dashboard";
import { HudVisibilityToggle } from "./HudVisibilityToggle";
import { useCockpitView } from "../cockpitView";
import { useMotionView } from "../../../store/session/networkViews";
import { useVehicleEditorStore } from "../../../worldBuilder/vehicleEditor/vehicleEditorStore";
import { useGameStore } from "../../../store/presentation/gameStore";
import { useSocialStore } from "../../../store/social/socialStore";
import { useUIStore } from "../../../store/menus/uiStore";
import { vehicleSystems } from "../../../vehicles/vehicleSystems";
import "../worldCockpit.css";

/** A tap on the physical cluster exposes the numbers behind the needles.
 * Subscribe only while this page is open, independently of the controls. */
function InstrumentReadings() {
  const mph = usePreferencesStore(s => s.speedUnit === "mph");
  const { speed, gear, rpm, fuel, temp, mask } = useVehicleTelemetryStore(useShallow(({ data }) => {
    const power = displayPower(data);
    const current = data.signal === "live" && (power === "running" || power === "on" || power === "cranking");
    return {
      speed: current ? data.speedKph : null,
      gear: current ? data.gear : null,
      rpm: current ? data.rpm : null,
      fuel: current ? data.fuelLiters : null,
      temp: current ? data.tempC : null,
      mask: current ? data.cockpitMask : null,
    };
  }));
  const selector = mask === null ? null : unpackCockpit(mask);
  const park = selector?.automatic && selector.gear === 8;
  const vsc = !selector ? "—" : selector.assist === 1 ? "SPORT" : selector.assist === 3 ? "OFF" : "NORMAL";
  const number = (value: number | null, divisor = 1, decimals = 0) =>
    value !== null && Number.isFinite(value) ? (value / divisor).toFixed(decimals) : "—";
  return <dl className="dashboard-readings" aria-label="Current instrument readings">
    <div><dt>{mph ? "MPH" : "KM/H"}</dt><dd>{number(speed, mph ? MPH_TO_KPH : 1)}</dd></div>
    <div><dt>GEAR</dt><dd>{park ? "P" : !Number.isInteger(gear) ? "—" : gear === -1 ? "R" : gear === 0 ? "N" : gear}</dd></div>
    <div><dt>RPM</dt><dd>{number(rpm)}</dd></div>
    <div><dt>FUEL · L</dt><dd>{number(fuel, 1, 1)}</dd></div>
    <div><dt>TEMP · °C</dt><dd>{number(temp)}</dd></div>
    <div data-sport={selector?.assist === 1}><dt>VSC</dt><dd>{vsc}</dd></div>
  </dl>;
}

/** Display settings use the same saved preferences as the driving HUD. The
 * preview mounts the real instruments, so color, engine dimming and brightness
 * cannot drift into a separate mock. No vehicle command is sent here. */
export function BrightnessPage() {
  const level = usePreferencesStore((s) => s.dashboardBrightness);
  const gaugeDisplay = useCockpitView(s => s.gaugeDisplay);
  const integrated = useCockpitView(s => s.integrated);
  const centerConsole = useCockpitView(s => s.centerConsole);
  const vehicle = useMotionView(s => s.getMe()?.vehicle_id ?? null);
  const savedView = useVehicleEditorStore(s => vehicle ? Boolean(s.cameras[vehicle]) : false);
  const editorSession = useSocialStore(s => s.view?.alpha?.active?.mode === "editor");
  const editorView = useVehicleEditorStore(s => s.view);
  const cameraMode = useGameStore(s => s.camera);
  const editing = editorSession && editorView !== "chase" && cameraMode === (editorView === "bird" ? "BIRDS_EYE" : "FIRST_PERSON");
  const roadVehicle = vehicle !== null && vehicleSystems(vehicle) === "road";
  const percent = Math.round(level * 100);
  const change = (value: number) =>
    usePreferencesStore.getState().update({
      dashboardBrightness: Math.round(value) / 100,
    });
  return (
    <div className="cockpit-brightness-page">
      <div className="dashboard-preview" aria-label="Dashboard preview">
        <InstrumentReadings />
        <Dashboard />
      </div>
      <fieldset className="dashboard-preferences">
        <legend>DASHBOARD</legend>
        <label htmlFor="dashboard-brightness">
          Brightness <output htmlFor="dashboard-brightness">{percent}%</output>
        </label>
        <input
          id="dashboard-brightness"
          type="range"
          role="slider"
          aria-label="Dashboard brightness"
          aria-disabled="false"
          aria-valuemin={10}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${percent} percent`}
          min={10}
          max={100}
          step={5}
          value={percent}
          onChange={(e) => change(Number(e.currentTarget.value))}
          onKeyDown={(e) => {
            // Explicit steps also support controller-generated keyboard events.
            const step = {
              ArrowLeft: -5,
              ArrowDown: -5,
              ArrowRight: 5,
              ArrowUp: 5,
            }[e.key];
            if (step === undefined && e.key !== "Home" && e.key !== "End")
              return;
            e.preventDefault();
            e.stopPropagation();
            change(
              e.key === "Home"
                ? 10
                : e.key === "End"
                  ? 100
                  : percent + (step ?? 0),
            );
          }}
        />
        <div>
          <button type="button" onClick={() => change(100)}>
            RESET BRIGHTNESS
          </button>
          <HudVisibilityToggle id="gauges" label="Dashboard on driving HUD" />
        </div>
        <p id="gauge-display-label">Gauge display</p>
        <div className="gauge-style-buttons" role="group" aria-labelledby="gauge-display-label">
          <button type="button" aria-pressed={gaugeDisplay === "auto"}
            onClick={() => useCockpitView.setState({ gaugeDisplay: "auto" })}>Auto</button>
          <button type="button" aria-pressed={gaugeDisplay === "on-screen"}
            onClick={() => useCockpitView.setState({ gaugeDisplay: "on-screen" })}>On-screen needle gauges</button>
        </div>
        <p>Auto uses the vehicle’s built-in instruments when available.</p>
      </fieldset>
      <fieldset className="dashboard-preferences">
        <legend>CAMERA PLACEMENT</legend>
        <button type="button" disabled={!roadVehicle || editorSession}
          onClick={() => useUIStore.getState().setCockpitTab("camera")}>Adjust camera</button>
        <p>Adjust field of view, seat position, aim and framing. Camera settings save separately for each vehicle in this browser.</p>
        {vehicle && <button type="button" className="cockpit-reset-view" disabled={!savedView || editing}
          onClick={() => useVehicleEditorStore.getState().resetCamera(vehicle)}>Reset driver view</button>}
        {editorSession ? <p>Use the Camera tab in World Editor while editing a vehicle.</p>
          : savedView && <p>Your saved view is active. Reset restores this vehicle’s default driver view.</p>}
      </fieldset>
      <fieldset className="dashboard-preferences">
        <legend>DRIVER VIEW · FR-S / BRZ</legend>
        <button type="button" aria-pressed={integrated} onClick={() => useCockpitView.setState({ integrated: !integrated })}>
          Integrated dashboard instruments
        </button>
        <p>Touch the wheel to steer, hold its hub for the horn, or select a stalk for its controls.</p>
        <button type="button" aria-pressed={centerConsole} onClick={() => useCockpitView.setState({ centerConsole: !centerConsole })}>
          CENTER CONSOLE DISPLAY
        </button>
        <p>The vehicle’s center screen has NAV, RADIO and CAR pages. Tap the screen for full controls; selecting GPS, Console or Drive there also selects the screen’s page. Turn this display off to use floating navigation and radio widgets.</p>
        <p>Three racing gauges sit directly above the center vents: NOS, HP and ULT. HP shows car condition in an unarmed room and vehicle health in combat. ULT stays unavailable until the room allows combat. The Car page also shows engine temperature.</p>
      </fieldset>
    </div>
  );
}
