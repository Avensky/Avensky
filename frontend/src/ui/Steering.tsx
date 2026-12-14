/** Driving-wheel composition. The wheel owns steering input; the separate saved
 * stalks visibility switch only mounts/unmounts the lever source and its cleanup. */
import "./Cockpit/driverConsole.css";
import { memo } from "react";
import { useInputStore } from "../store/input/inputStore";
import { useMotionView } from "../store/session/networkViews";
import { activeBoatPropulsion } from "../vehicles/activeBoatPropulsion";
import { TouchStick } from "../controls/TouchControls";
import { MAX_WHEEL_ANGLE } from "../controls/wheelGeometry";
import { WheelArtwork } from "./Cockpit/WheelArtwork";
import { ColumnStalks } from "./Cockpit/ColumnStalks";
import { usePreferencesStore } from "../store/preferences/index";
const WheelRotor = memo(function WheelRotor() {
  const steer = useInputStore((s) => s.input.steer);
  return (
    <div
      className="wheel-rotor"
      style={{ transform: `rotate(${steer * MAX_WHEEL_ANGLE}deg)` }}
    >
      <WheelArtwork />
    </div>
  );
});
export default function Steering({ showStalks = true, showWheel = true }: { showStalks?: boolean; showWheel?: boolean } = {}) {
  const levers = usePreferencesStore((s) => s.hudGroups.stalks);
  const wheel = usePreferencesStore((s) => s.hudGroups.wheel);
  const propulsion = useMotionView(activeBoatPropulsion);
  if (propulsion) return wheel && showWheel ? <div className="small-boat-steering"><TouchStick axis="steer" /></div> : null;
  return (
    <div className="wheel-assembly" aria-label="Driver steering wheel" data-wheel-visible={wheel && showWheel}>
      {levers && showStalks && <ColumnStalks />}
      {wheel && showWheel && <TouchStick axis="steer" wheel>
        <WheelRotor />
      </TouchStick>}
    </div>
  );
}
