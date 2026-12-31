import { useMenuInputDevice } from "../components/controller/useMenuInputDevice";
import { combatKeyLabel } from "../store/preferences/keyBindings";
import { usePreferencesStore } from "../store/preferences/index";
import type { UnpoweredBoatPropulsion } from "./boatPropulsion";

export function BoatControlHint({ propulsion }: { propulsion: UnpoweredBoatPropulsion }) {
  const device = useMenuInputDevice();
  const bindings = usePreferencesStore(state => state.bindings);
  const [forward, reverse, steer] = device === "controller" ? ["RT/R2", "LT/L2", "left stick"]
    : device === "touch" ? ["Hold", "Hold", "steering stick"]
    : [combatKeyLabel(bindings.forward), combatKeyLabel(bindings.reverse),
      combatKeyLabel(bindings.left) + "/" + combatKeyLabel(bindings.right)];
  return <p className="ww-note">{propulsion === "sail"
    ? `${forward} sheet in · ${reverse} ease sheet · ${steer} rudder. Release to hold trim. Tack across a headwind.`
    : `${forward} paddle forward · ${reverse} backstroke · ${steer} turn while paddling. Release to glide.`}</p>;
}
