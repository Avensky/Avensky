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

/** Display settings use the same saved preferences as the driving HUD. The
 * preview mounts the real instruments, so color, engine dimming and brightness
 * cannot drift into a separate mock. No vehicle command is sent here. */
export function BrightnessPage() {
  const level = usePreferencesStore((s) => s.dashboardBrightness);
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
      <div className="dashboard-preview" aria-label="Dashboard preview">
        <Dashboard />
      </div>
    </div>
  );
}
