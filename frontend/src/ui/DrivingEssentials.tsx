import type { ReactNode } from "react";
import { ControlGlyph } from "../components/controller/ControlGlyph";
import { useMenuInputDevice } from "../components/controller/useMenuInputDevice";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { TacticalLauncher } from "./Tactical/TacticalWheel";
import { DrivingHintDismiss } from "./DrivingHintDismiss";
import "./drivingEssentials.css";

const keyLabel = (code: string) => code === "Space" ? "Space" : code.replace(/^Key|^Digit/, "");

/** General Actions stays beside the physical controls, separate from Comms. */
export function DrivingEssentials({ children }: { children?: ReactNode }) {
  const device = useMenuInputDevice();
  const bindings = usePreferencesStore(state => state.bindings);
  const hints = usePreferencesStore(state => state.drivingHints);
  return <section className="driving-essentials" data-driving-controls aria-label="Driving actions and hints" data-input-device={device}
    onPointerDownCapture={event => {
      if (!(event.target as Element).closest("button")) return;
      // A mouse/touch click must not leave Space focused on a button while driving.
      event.preventDefault();
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && event.currentTarget.contains(focused)) focused.blur();
    }} onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
    <div className="driving-quick-actions"><TacticalLauncher />{children}</div>
    {device !== "touch" && hints && <div className="driving-brake-hints">
      <div className="driving-brake-hints-copy">
      <span><ControlGlyph controller="LT" keyboard={keyLabel(bindings.brake)} />Service brake</span>
      <span><ControlGlyph controller="B" keyboard={keyLabel(bindings.handbrake)} />E-brake · hold</span>
      </div>
      <DrivingHintDismiss />
    </div>}
  </section>;
}
