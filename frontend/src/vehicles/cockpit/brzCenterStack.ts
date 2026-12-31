import type { Object3D } from "three";
import { useInputStore } from "../../store/input/inputStore";
import { unpackCabin } from "../../store/input/protocol/cabinMasks";
import { cockpitStatus, unpackCockpit } from "../../store/input/protocol/cockpitMasks";
import { hasFlag, VehicleFlags } from "../../store/input/protocol/inputMasks";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useVehicleTelemetryStore, type VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";
import { displayPower, instrumentBrightness } from "../../ui/Dashboard/dashboardModel";
import { starterDriverModel } from "../../utils/starterDriverCamera";
import type { BrzAction } from "./brzActions";
import { bindStackHardware, bindStackLegends, BRZ_RADIO_KEYS, dials, hazard, switches, type RadioLights } from "./brzStackHardware";
export { BRZ_RADIO_KNOBS, BRZ_RADIO_KEYS } from "./brzStackHardware";

const telemetry = () => useVehicleTelemetryStore.getState().data;
const inputs = () => useInputStore.getState();
const climate = ["ac", "recirculate", "fan", "frontDefrost", "rearDefrost"] as const;
const climateIds = ["ac", "recirculate", "fan", "front-defrost", "rear-defrost"];
const legends = ["Air conditioning", "Recirculate air", "Cabin fan", "Windshield defrost", "Rear defrost"];

function confirmed(data: VehicleTelemetry) {
  const cabin = unpackCabin(data.cabinMask ?? undefined);
  let bits = Number(data.absEnabled) | Number(data.tcsEnabled) << 1 |
    Number(unpackCockpit(data.cockpitMask ?? undefined).assist === 1) << 2;
  for (let i = 0; i < climate.length; i++) if (cabin[climate[i]]) bits |= 8 << i;
  return bits;
}

// The physical switches share the cabin command path. Preserve pending fan,
// airflow and ignition changes even when two keys are pressed in one packet.
function flip(index: number) {
  const input = inputs(), mask = telemetry().cabinMask ?? undefined;
  const state = unpackCabin(input.input.cabin_mask ?? mask);
  const key = climate[index];
  if (key === "fan") input.setCabin({ fan: state.fan ? 0 : 2 }, mask);
  else if (key === "frontDefrost") input.setCabin(state.frontDefrost
    ? { frontDefrost: false, airflow: 0 }
    : { frontDefrost: true, airflow: 4, recirculate: false }, mask);
  else if (key === "recirculate" && state.frontDefrost)
    input.setCabin({ frontDefrost: false, airflow: 0, recirculate: true }, mask);
  else input.setCabin({ [key]: !state[key] }, mask);
}

export function createStackActions(state: { active(): boolean; confirmed(): number; pressHazard(): void }) {
  const ready = (version: number) => {
    const data = telemetry();
    return state.active() && data.signal === "live" && starterDriverModel(data.vehicleId) === "brz" &&
      data.config.cockpitVersion >= version;
  };
  const assist = () => unpackCockpit(telemetry().cockpitMask ?? undefined).assist;
  const canChangeTrac = () => ready(2) && assist() !== 3 && !cockpitStatus(telemetry().cockpitMask).tractionLatchedOff;
  const stopped = () => (telemetry().speedKph ?? Infinity) <= 1.8;
  const actions: BrzAction[] = [
    { id: "brz-hazards", label: "Hazard lights", point: hazard, radius: .011,
      enabled: () => ready(0),
      pressed: () => hasFlag(inputs().input.vehicleMask, VehicleFlags.HAZARDS),
      activate() {
        state.pressHazard();
        inputs().toggleVehicleFlag(VehicleFlags.HAZARDS);
      } },
    { id: "brz-abs", label: "Anti-lock braking", point: dials[0], radius: .017,
      enabled: () => ready(0), pressed: () => !!(state.confirmed() & 1),
      activate: () => inputs().toggleVehicleFlag(VehicleFlags.ABS) },
    { id: "brz-trac", label: "Traction control", point: dials[1], radius: .017,
      enabled: canChangeTrac,
      pressed: () => !!(state.confirmed() & 2),
      description: "Tap to toggle TRAC. Hold for 3 seconds while stopped to lock TRAC off until engine shutdown.",
      holdMs: () => stopped() ? 3100 : Infinity,
      activateHeld() {
        if (canChangeTrac() && stopped()) inputs().setAssist(3, false);
      },
      activate() {
        const tcs = telemetry().tcsEnabled;
        inputs().setAssist(assist() === 1 ? 1 : tcs ? 2 : 0, !tcs);
      } },
    { id: "brz-sport", label: "VSC Sport", point: dials[2], radius: .017,
      enabled: () => ready(2), pressed: () => !!(state.confirmed() & 4),
      activate() {
        const tcs = telemetry().tcsEnabled;
        inputs().setAssist(assist() === 1 ? (tcs ? 0 : 2) : 1, tcs);
      } },
    ...switches.map((point, i) => ({
      id: "brz-" + climateIds[i], label: legends[i], point, radius: .014,
      enabled: () => ready(5), pressed: () => !!(state.confirmed() & (8 << i)),
      activate: () => flip(i),
    })),
  ];
  // Recheck capabilities on release. The car or its signal can change while
  // a pointer is captured, before the projected controls have been hidden.
  for (const action of actions) {
    const request = action.activate;
    action.activate = () => { if (action.enabled?.()) request(); };
  }

  return actions;
}

export function prepareBrzCenterStack(root: Object3D) {
  const controls = bindStackHardware(root);
  if (!controls) return;
  const face = bindStackLegends(root);
  let active = false, disposed = false, bits = 0, last = 0;
  const turns = [0,0];
  // The atlas indexes both knobs first, followed by the six keycaps.
  const hazardIndex = turns.length + BRZ_RADIO_KEYS.length;
  const offsets = Array<number>(hazardIndex).fill(0);
  const pulses = Array<number>(hazardIndex + 1).fill(-Infinity);
  const positions = Array<number>(8).fill(0);
  const actions = createStackActions({ active: () => active && !disposed, confirmed: () => bits, pressHazard: () => { pulses[hazardIndex] = Infinity; } });
  let previous: VehicleTelemetry | undefined;
  function spring(index: number, now: number, reduced: boolean) {
    if (pulses[index] === Infinity) pulses[index] = now;
    const elapsed = now - pulses[index];
    return reduced || elapsed < 0 ? 0 : Math.min(1, Math.max(0, (.2 - elapsed) / .12));
  }
  return {
    actions,
    setRadioKnob(side: "left" | "right", rotations: number, push: boolean) {
      if (disposed || !Number.isFinite(rotations)) return;
      const index = side === "left" ? 0 : 1;
      turns[index] = rotations % 1;
      if (push && active) pulses[index] = Infinity;
    },
    pressRadioKey(index: number) {
      if (active && !disposed && Number.isInteger(index) && index >= 0 && index < BRZ_RADIO_KEYS.length)
        pulses[turns.length + index] = Infinity;
    },
    update(visible: boolean, now: number, reduced: boolean, radio?: RadioLights) {
      if (disposed || (!visible && !active)) return;
      const dt = now - last;
      const snap = !active || !visible || reduced || dt < 0;
      active = visible; last = now;
      if (!active) pulses.fill(-Infinity);
      const data = telemetry();
      if (data !== previous && data.signal === "live") bits = confirmed(data);
      previous = data;
      if (face) {
        const powered = displayPower(data);
        const on = powered === "running" || powered === "on" || powered === "cranking";
        face.mesh.visible = active;
        const prefs = usePreferencesStore.getState();
        if (active) face.update(bits, turns, on, instrumentBrightness(prefs.dashboardBrightness, on, prefs.highContrast), radio);
      }
      for (let i = 0; i < turns.length; i++) {
        const press = .002 * spring(i, now, reduced);
        controls.move(i, active ? -turns[i] * Math.PI * 2 : 0, press);
        if (press !== offsets[i]) { offsets[i] = press; face?.press(i, press); }
      }
      for (let i = turns.length; i < hazardIndex; i++) {
        if (pulses[i] === -Infinity && offsets[i] === 0) continue;
        const press = .0008 * spring(i, now, reduced);
        if (press === 0) pulses[i] = -Infinity;
        if (press === offsets[i]) continue;
        controls.pressRadioKey(i - turns.length, press);
        face?.press(i, press);
        offsets[i] = press;
      }
      controls.hazard(.003 * spring(hazardIndex, now, reduced), active && hasFlag(inputs().input.vehicleMask, VehicleFlags.HAZARDS));
      for (let i = 0; i < positions.length; i++) {
        const target = active && (bits & (1 << i)) ? 1 : 0;
        const step = Math.max(0, dt) / .15;
        const diff = target - positions[i];
        positions[i] = snap || Math.abs(diff) <= step ? target : positions[i] + Math.sign(diff)*step;
        controls.move(i+2, positions[i] * (i < 3 ? -1.18 : .52));
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      face?.dispose(); controls.dispose();
    },
  };
}
