import { useEffect, useLayoutEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3, type Group, type Object3D, type WebGLRenderer } from "three";
import { useNetworkStore } from "../../store/session/networkStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useInputStore } from "../../store/input/inputStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useHubStore } from "../../game/hub/hubStore";
import { useCombatStore } from "../../combat/combatStore";
import { combatAllowed } from "../../combat/combatCapability";
import { startVehicleTelemetry, useVehicleTelemetryStore } from "../../store/telemetry/vehicleTelemetryStore";
import { useMapTelemetryStore } from "../../store/telemetry/mapTelemetry";
import { useWorldStore } from "../../store/world/worldStore";
import { useNavigationStore } from "../../store/world/navigationStore";
import { currentRating, useRadioStore } from "../../store/radio/radioStore";
import { roadClosures } from "../../navigation/lanes/liveDrivingMap";
import { prepareBrzHardware } from "../../game/preview/brzHardware";
import { bindWindshieldSurface, getDriverWiperSweep } from "../../effects/windshieldSurface";
import { useCockpitView } from "../../ui/Cockpit/cockpitView";
import { bindDriverCockpit, detailedConsole, projectCockpitPanel, projectCockpitTarget, projectCockpitWheel, projectCockpitKeepout } from "./cockpitProjection";
import { bindCockpitKeepout } from "./cockpitKeepouts";
import { prepareBrzSteering } from "./brzCockpitRig";
import { prepareBrzInstrumentDetail } from "./brzInstrumentDetail";
import { prepareBrzInstruments } from "./brzInstruments";
import { prepareBrzColumnTargets } from "./brzColumnTargets";
import { prepareRacingGauges } from "./racingGauges";
import { prepareNativeConsole } from "./nativeConsole";
import { createNativeConsoleNavigation } from "./nativeConsoleNavigation";
import { prepareBrzRearViewMirror, type RearViewFrame } from "./rearViewMirror";
import { prepareBrzSideMirrors } from "./sideMirrors";
import { prepareDriverViewBatches } from "./driverViewBatches";
import { bindBrzPedalSource } from "./brzPedalSource";
import { prepareBrzGearLever } from "./brzGearLever";
import { sampleDriverSteering } from "../drivers/driverSteering";
import { prepareBrzMapKey } from "./brzMapKey";
import { prepareBrzIgnition } from "./brzIgnitionHardware";
import { bindBrzFocus, useBrzFocus } from "./brzFocus";
import { bindBrzActions } from "./brzActions";
import { prepareBrzDoors } from "./brzDoors";
import { prepareBrzClusterButtons } from "./brzClusterButtons";
import { prepareBrzCenterStack, BRZ_RADIO_KNOBS } from "./brzCenterStack";
import { prepareBrzRadioControls } from "./brzRadioControls";
import { driverCabinProfile, bindBrzWheelLift, resolveBrzWheelLift } from "./brzWheelPosition";
import { readDriverEye, withDriverHeadVisible } from "../drivers/driverEye";
import { swiftShaderContext } from "../../world/forwardBoxDraw";
import { combatHealth } from "../../ui/FuturisticHUD/resourceModel";

const cluster = new Vector3(.36, .76, .44);

function prepareCockpit(model: Object3D, player: string, renderer: WebGLRenderer) {
  let capability = swiftShaderContext(renderer);
  const displayCapability = () => capability;
  const restoreCapability = () => { capability = swiftShaderContext(renderer); };
  renderer.domElement.addEventListener("webglcontextrestored", restoreCapability);
  const steering = prepareBrzSteering(model);
  const instruments = prepareBrzInstruments(model);
  const column = prepareBrzColumnTargets(model);
  // Keep both lever assemblies in the tunnel mesh animated by the local driver.
  const hardware = prepareBrzHardware(model as Group, { splitLevers: false });
  const gauges = prepareRacingGauges(model);
  const console = prepareNativeConsole(model, displayCapability);

  const detail = prepareBrzInstrumentDetail(instruments?.face, gauges.faces, console?.face);
  const navigation = createNativeConsoleNavigation();
  const mirror = prepareBrzRearViewMirror(model);
  const sides = prepareBrzSideMirrors(model);
  const lift = bindBrzWheelLift(player);
  // Alpha keeps the passenger trim clear. The original armrest and handles
  // own the door controls, and the wiper stalk still opens its panel.
  const doors = prepareBrzDoors(model, player);
  const stack = prepareBrzCenterStack(model);
  const ignition = stack && prepareBrzIgnition(model);
  const mapKey = stack && console && prepareBrzMapKey(model);
  const focus = bindBrzFocus(player, model, {
    cluster: instruments?.face.corners, pods: gauges.gaugeCorners,
    console: console?.screenCorners, map: console?.screenCorners,
    switches: stack ? [new Vector3(.12, .654, .36), new Vector3(-.13, .654, .36),
      new Vector3(.12, .493, .347), new Vector3(-.13, .493, .347)] : undefined,
  });
  const clusterButtons = prepareBrzClusterButtons(model);
  const radio = (stack || console) && prepareBrzRadioControls(stack, BRZ_RADIO_KNOBS);
  const actions = bindBrzActions([...(stack?.actions ?? []), ...(radio?.actions ?? []),
    ...(mapKey ? [mapKey.action] : []),
    ...(ignition ? [{ id: "brz-ignition", label: "Ignition key", point: ignition.center, radius: .023,
      minimum: 42, activate: () => {} }] : []),
    ...(clusterButtons?.actions ?? []), ...(doors?.actions ?? [])]);
  const lever = prepareBrzGearLever(model, player);
  const releasePedals = bindBrzPedalSource(player, model);
  const forward = prepareDriverViewBatches(model);
  const keepout = bindCockpitKeepout("mirror");
  const gaugeKeepout = bindCockpitKeepout("racing-gauges");
  const consoleKeepout = bindCockpitKeepout("console");
  const gaugePerimeter = [0, 1, 3, 2].map(index => gauges.gaugeCorners[index]);
  const consolePerimeter = console && [0, 1, 3, 2].map(index => console.screenCorners[index]);
  const mirrorEye = new Vector3(), eye: [number, number, number] = [0, 0, 0];
  const glass = bindWindshieldSurface(player, model, Boolean(hardware.wipers));
  const projection = bindDriverCockpit(player, { wheel: Boolean(steering), instruments: Boolean(instruments),
    stalks: Boolean(column), console: Boolean(console && stack && ignition) });
  return { focus, ignition, mapKey, detail, lift, doors, actions, stack, radio, clusterButtons, steering, instruments, column, hardware, gauges, console, navigation, mirror, sides, lever, forward, keepout,
    gaugeKeepout, consoleKeepout, gaugePerimeter, consolePerimeter, mirrorEye, eye, projection,
    dispose() { renderer.domElement.removeEventListener("webglcontextrestored", restoreCapability);
      focus.dispose(); detail.dispose(); keepout.dispose(); gaugeKeepout.dispose(); consoleKeepout.dispose(); projection.dispose(); glass();
      ignition?.dispose(); mapKey?.dispose(); actions.dispose(); radio?.dispose(); doors?.dispose(); stack?.dispose(); clusterButtons?.dispose(); lift.dispose();
      releasePedals(); forward.dispose(); lever?.dispose(); sides.dispose(); mirror?.dispose(); console?.dispose(); gauges.dispose();
      hardware.dispose(); instruments?.dispose(); steering?.dispose(); } };
}

function LocalCockpit({ model, player }: { model: Object3D; player: string }) {
  const renderer = useThree(state => state.gl);
  const rig = useRef<ReturnType<typeof prepareCockpit> | null>(null);
  useLayoutEffect(() => {
    const current = prepareCockpit(model, player, renderer); rig.current = current;
    return () => { rig.current = null; current.dispose(); };
  }, [model, player, renderer]);
  useEffect(startVehicleTelemetry, []);

  // Body/actor transforms run at -20, seated pose at -10 and the camera at -1.
  // Project after those updates so each target follows this frame's image.
  useFrame(({ camera, size, clock, gl }, delta) => {
    const current = rig.current;
    if (!current) return;
    const preferences = usePreferencesStore.getState();
    const presentation = useCockpitView.getState();
    const network = useNetworkStore.getState();
    const ui = useUIStore.getState(), game = useGameStore.getState();
    const driverView = network.playerId === player && network.connected &&
      game.camera === "FIRST_PERSON" && !game.editor && ui.screen === "sandbox" && ui.overlay !== "vehicle_select" &&
      !useCombatStore.getState().scope && !useHubStore.getState().actors[player];
    const active = presentation.integrated && driverView;
    if (!active || ui.overlay !== null || gl.xr.isPresenting || network.getMe()?.health?.defeated)
      current.focus.reset();
    const profile = driverView ? driverCabinProfile(player) : undefined;
    const lift = driverView ? resolveBrzWheelLift(player, readDriverEye(player, "brz")?.[1]) : 0;
    current.lift.update(lift);
    const steer = sampleDriverSteering(player, "brz", useInputStore.getState().input.steer, clock.elapsedTime);
    current.steering?.update(steer, lift, profile?.wheelTilt);
    current.hardware.wipers?.(preferences.reducedMotion ? 0 : getDriverWiperSweep(player));
    const data = useVehicleTelemetryStore.getState().data;
    const target = useBrzFocus.getState().target;
    const showGauges = preferences.hudGroups.gauges || target === "pods";
    const tab = target === "map" ? "nav" : presentation.consoleTab;
    current.ignition?.update(data, delta, active, preferences.reducedMotion);
    current.mapKey?.update(active);
    current.doors?.update(data, delta, driverView, preferences.reducedMotion);
    const radio = useRadioStore.getState();
    current.stack?.update(driverView, clock.elapsedTime, preferences.reducedMotion, radio);
    current.clusterButtons?.update(data, clock.elapsedTime, driverView, preferences.reducedMotion);
    const armed = combatAllowed();
    const health = combatHealth(network.connected ? network.getMe() : null);
    model.updateWorldMatrix(true, false);
    // lookAt/rotateX change the camera quaternion after their internal matrix
    // read. Projection runs before WebGLRenderer refreshes the camera itself.
    camera.updateMatrixWorld(true);
    camera.getWorldPosition(current.mirrorEye);
    model.worldToLocal(current.mirrorEye).toArray(current.eye);
    const refine = active && !gl.xr.isPresenting && ui.overlay === null && showGauges &&
      gl.getPixelRatio() < Math.min(window.devicePixelRatio, 2);
    const refineRadio = active && (tab === "radio" || tab === "nav") &&
      ui.overlay === null && !gl.xr.isPresenting && gl.getPixelRatio() < Math.min(window.devicePixelRatio, 2);
    const compact = current.detail.project(model, camera, size, driverView, refine, refineRadio);
    current.gauges.update(data, { placement: presentation.gaugePlacement, combatAllowed: armed, health,
      brightness: preferences.dashboardBrightness, highContrast: preferences.highContrast,
      visible: active && showGauges }, gl.xr.isPresenting ? undefined : current.detail);
    if (game.camera === "FIRST_PERSON" && (gl.xr.isPresenting || current.detail.clusterInView)) current.instruments?.update(data, {
      compact, reducedMotion: preferences.reducedMotion, trip: current.clusterButtons?.trip, door: current.doors?.status,
      units: preferences.speedUnit, speedScale: preferences.frsAnalogScale,
      brightness: preferences.dashboardBrightness, highContrast: preferences.highContrast });
    current.detail.show(refine ? gl.domElement.parentElement : null, current.eye, steer, lift);
    current.forward.update(driverView ? camera : null);
    const view: RearViewFrame = { profile, active: driverView, elapsedSeconds: clock.elapsedTime, compact: size.width < 1000,
      eye: current.eye, withDriverVisible: (render, rear) => withDriverHeadVisible(player, render, rear) };
    const mirrorRect = current.mirror?.update(view, { camera, size, pixelRatio: gl.xr.isPresenting ? 0 : gl.getPixelRatio() });
    current.sides.update(camera, view, size);
    current.keepout.update(mirrorRect);
    current.gaugeKeepout.update(active && showGauges
      ? projectCockpitKeepout(model, camera, current.gaugePerimeter, size) : undefined);
    current.consoleKeepout.update(driverView && current.consolePerimeter
      ? projectCockpitKeepout(model, camera, current.consolePerimeter, size) : undefined);
    const project = (point: Vector3, radius: number, minimum?: number) => projectCockpitTarget(model, camera, point, radius, size, minimum);
    const face = active && current.instruments
      ? projectCockpitPanel(model, camera, current.instruments.face.corners, size) : undefined;
    const controls = active ? {
      wheel: current.steering && projectCockpitWheel(model, camera, current.steering.center, current.steering.radius, size),
      lights: current.column?.lights && project(current.column.lights, .025),
      wipers: current.column?.wipers && project(current.column.wipers, .025),
      cruise: current.column?.cruise && project(current.column.cruise, .022),
      instruments: face?.visible ? face : project(cluster, .035),
    } : {};
    const blocked = Object.values(controls).filter(rect => rect != null);
    const console = active && current.console
      ? projectCockpitPanel(model, camera, current.console.screenCorners, size, target === "map" ? [] : blocked, target === "map") : undefined;
    if (driverView && current.console) {
      const navigation = useNavigationStore.getState();
      const map = useWorldStore.getState().map;
      // Text fits before both touch-sized rating buttons do in portrait.
      const compactRadio = !(console?.visible && console.width >= 186 && console.height >= 85);
      const pose = useMapTelemetryStore.getState();
      // The waiting screen consumes no map geometry. Keep the last valid
      // routing sample through the outage and resample current inputs on return.
      const navigationView = tab === "nav" && map && Number.isFinite(pose.x) && Number.isFinite(pose.z)
        ? current.navigation.sample(map, pose, navigation.destination, navigation.mission,
          roadClosures(map.authored_layout, network.snapshot)) : undefined;
      current.console.update(data, { tab, brightness: preferences.dashboardBrightness,
        highContrast: preferences.highContrast, units: preferences.speedUnit, combatAllowed: armed, health,
        radio, compactRadio, rating: detailedConsole(console) && tab === "radio" && radio.powered && radio.credits
          ? currentRating(radio.credits.id)?.mine ?? 0 : undefined, navigation: navigationView,
        songNotice: radio.powered && radio.playing ? radio.songNotice : undefined,
        stationNotice: tab === "nav" ? current.radio?.stationNotice() : undefined,
        mapRange: presentation.mapRange });
    }
    current.detail.showRadio(refineRadio && console?.visible ? gl.domElement.parentElement : null);
    const racingGauges = active && showGauges
      ? projectCockpitPanel(model, camera, current.gauges.gaugeCorners, size,
          target === "pods" ? [] : [...blocked, ...(console ? [console] : [])], target === "pods") : undefined;
    current.actions.update(model, camera, size, active && ui.overlay === null);
    // Use the fitted key bank even when the optional switch animations are unavailable.
    const dials = !current.radio && console?.visible && current.console ? {
      tuneDial: project(current.console.tuneDial, .010, 36),
      volumeDial: project(current.console.volumeDial, .010, 36),
    } : {};
    current.projection.update(active, { ...controls, ...dials, console, racingGauges });
  });
  return null;
}

/** A remote car must never replace local controls or claim the rain surface. */
export function BrzDriverCockpit({ model, entityId }: { model: Object3D; entityId?: string }) {
  const local = useNetworkStore(s => s.playerId);
  if (!local || (entityId !== undefined && entityId !== local)) return null;
  return <LocalCockpit key={local} model={model} player={local} />;
}
