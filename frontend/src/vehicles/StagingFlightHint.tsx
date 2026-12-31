import { useMenuInputDevice } from "../components/controller/useMenuInputDevice";
import { combatKeyLabel } from "../store/preferences/keyBindings";
import { usePreferencesStore } from "../store/preferences/index";
import type { TestMotion } from "./stagingTestVehicles";

export function StagingFlightHint({ motion }: { motion: TestMotion }) {
  const device = useMenuInputDevice();
  const bindings = usePreferencesStore(state => state.bindings);
  const keys = device === "controller"
    ? "RT/R2 throttle · left stick steer · B/Circle lift · LT/L2 descend."
    : device === "touch"
      ? "Use the steering control and hold Throttle, Lift, or Descend."
      : `${combatKeyLabel(bindings.forward)} throttle · ${combatKeyLabel(bindings.left)}/${combatKeyLabel(bindings.right)} steer · ${combatKeyLabel(bindings.handbrake)} lift · ${combatKeyLabel(bindings.brake)} descend.`;

  return <p className="ww-note">{keys} {motion === "plane"
    ? "Build speed on the runway before lifting."
    : "Lift from the pad before moving forward."}{motion === "drone" && " Release the controls to hover."}</p>;
}
