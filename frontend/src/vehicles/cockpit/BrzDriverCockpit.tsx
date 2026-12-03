import { useEffect, useLayoutEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3, type Group, type Object3D } from "three";
import { useNetworkStore } from "../../store/session/networkStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useInputStore } from "../../store/input/inputStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useHubStore } from "../../game/hub/hubStore";
import { useCombatStore } from "../../combat/combatStore";
import { combatAllowed } from "../../combat/combatCapability";
import { startVehicleTelemetry, useVehicleTelemetryStore } from "../../store/telemetry/vehicleTelemetryStore";
import { prepareBrzHardware } from "../../game/preview/brzHardware";
import { GARAGE_STATIONS, garageControlTargets } from "../../game/preview/garageStations";
import { bindWindshieldSurface, getDriverWiperSweep } from "../../effects/windshieldSurface";
import { useCockpitView } from "../../ui/Cockpit/cockpitView";
import { bindDriverCockpit, projectCockpitPanel, projectCockpitTarget } from "./cockpitProjection";
import { prepareBrzSteering } from "./brzCockpitRig";
import { prepareBrzInstruments } from "./brzInstruments";
import { prepareRacingGauges } from "./racingGauges";

const station = GARAGE_STATIONS.brz;
if (station.kind !== "wheel") throw new Error("BRZ cockpit requires a wheel station");
const targets = garageControlTargets(station);
const cluster = new Vector3(.36, .76, .44);
// Measured corners of the full model's radio face. Keep hit targets in that
// model frame so camera reframing and the chassis share one presentation.
const consoleCorners = [[.125, .755, .386], [-.12, .755, .386],
  [.125, .665, .360], [-.12, .665, .360]].map(point => new Vector3(...point));
const gaugeCorners = [[.156, .831, .389], [-.154, .831, .389],
  [.156, .757, .369], [-.154, .757, .369]].map(point => new Vector3(...point));

function prepareCockpit(model: Object3D, player: string) {
  const steering = prepareBrzSteering(model);
  const instruments = prepareBrzInstruments(model);
  const hardware = prepareBrzHardware(model as Group);
  const gauges = prepareRacingGauges(model);
  const glass = bindWindshieldSurface(player, model, Boolean(hardware.wipers));
  const projection = bindDriverCockpit(player);
  return { steering, instruments, hardware, gauges, projection,
    dispose() { projection.dispose(); glass(); gauges.dispose(); hardware.dispose(); instruments?.dispose(); steering?.dispose(); } };
}

function LocalCockpit({ model, player }: { model: Object3D; player: string }) {
  const rig = useRef<ReturnType<typeof prepareCockpit> | null>(null);
  useLayoutEffect(() => {
    const current = prepareCockpit(model, player); rig.current = current;
    return () => { rig.current = null; current.dispose(); };
  }, [model, player]);
  useEffect(startVehicleTelemetry, []);

  useFrame(({ camera, size }) => {
    const current = rig.current;
    if (!current) return;
    const preferences = usePreferencesStore.getState();
    const presentation = useCockpitView.getState();
    const network = useNetworkStore.getState();
    const ui = useUIStore.getState(), game = useGameStore.getState();
    const active = presentation.integrated && network.playerId === player && network.connected &&
      game.camera === "FIRST_PERSON" && !game.editor && ui.screen === "sandbox" && ui.overlay !== "vehicle_select" &&
      !useCombatStore.getState().scope && !useHubStore.getState().actors[player];
    current.steering?.update(useInputStore.getState().input.steer);
    current.hardware.wipers?.(preferences.reducedMotion ? 0 : getDriverWiperSweep(player));
    const data = useVehicleTelemetryStore.getState().data;
    if (game.camera === "FIRST_PERSON") current.instruments?.update(data, {
      units: preferences.speedUnit, brightness: preferences.dashboardBrightness, highContrast: preferences.highContrast });
    current.gauges.update(data, { placement: presentation.gaugePlacement, combatAllowed: combatAllowed(),
      brightness: preferences.dashboardBrightness, visible: active && preferences.hudGroups.gauges });
    model.updateWorldMatrix(true, false);
    const project = (point: Vector3, radius: number, minimum?: number) => projectCockpitTarget(model, camera, point, radius, size, minimum);
    const controls = active ? {
      wheel: current.steering && project(current.steering.center, .153, 80),
      lights: project(targets.signal, .025),
      wipers: project(targets.wipers, .025),
      cruise: project(targets.cruise, .022),
      instruments: project(cluster, .035),
    } : {};
    const blocked = Object.values(controls).filter(rect => rect != null);
    const console = active && presentation.centerConsole
      ? projectCockpitPanel(model, camera, consoleCorners, size, blocked) : undefined;
    const racingGauges = active && preferences.hudGroups.gauges
      ? projectCockpitPanel(model, camera, gaugeCorners, size, [...blocked, ...(console ? [console] : [])]) : undefined;
    current.projection.update(active, { ...controls, console, racingGauges }, Boolean(current.instruments));
  });
  return null;
}

/** A remote car must never replace local controls or claim the rain surface. */
export function BrzDriverCockpit({ model, entityId }: { model: Object3D; entityId?: string }) {
  const local = useNetworkStore(s => s.playerId);
  if (!local || (entityId !== undefined && entityId !== local)) return null;
  return <LocalCockpit key={local} model={model} player={local} />;
}
