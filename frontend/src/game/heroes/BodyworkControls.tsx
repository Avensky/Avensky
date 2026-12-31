import { GameButton } from "../../components/GameButton";
import type { VehicleDetail } from "../preview/vehicleDetailViews";
import {
  useBrzCabinStudio, useVehicleStudioStore, type VehicleStudioPart, type VehicleStudioPartState,
} from "./vehicleStudioStore";
import "./bodyworkControls.css";

const panels = [
  ["door-left", "Left door", "leftDoor"],
  ["door-right", "Right door", "rightDoor"],
  ["hood", "Hood", "engine"],
  ["trunk", "Trunk", "aero"],
  ["headlights", "Pop-up lights", "nose"],
] as const satisfies readonly [VehicleStudioPart, string, VehicleDetail][];

type Props = {
  available: readonly VehicleStudioPart[];
  opened: VehicleStudioPartState;
  ready: boolean;
  disabled: boolean;
  wipers?: boolean;
};

export function BodyworkControls({available, opened, ready, disabled, wipers}: Props) {
  if (!ready) return <p role="status">Loading body panels…</p>;
  if (!available.length && !wipers) return <p role="status">No movable panels on this model.</p>;
  return <div className="look-grid bodywork-grid" role="group" aria-label="Bodywork controls"
    data-controller-row data-controller-columns="2">
    {panels.filter(([part]) => available.includes(part)).map(([part, label, shot]) =>
      <GameButton key={part} variant="custom" className="look-tile" data-bodywork={part}
        aria-label={label} aria-pressed={opened[part]} disabled={disabled} pressFeedback
        onPress={() => {
          const studio = useVehicleStudioStore.getState();
          studio.focusDetail(shot, true);
          studio.setPart(part, !opened[part]);
        }}>
        <i className="look-art" aria-hidden="true"/>
        <small>{opened[part] ? "Open" : "Closed"}</small>
        <span>{label}</span>
      </GameButton>
    )}
    {wipers && <GameButton variant="custom" className="look-tile" data-bodywork="wipers"
      aria-label="Sweep windshield wipers" aria-description={opened.hood ? "Close hood first" : undefined}
      disabled={disabled || opened.hood} pressFeedback
      onPress={() => {
        useVehicleStudioStore.getState().focusDetail("glass", true);
        useBrzCabinStudio.getState().requestSweep();
      }}>
      <i className="look-art" aria-hidden="true"/>
      <small>{opened.hood ? "Close hood first" : "Sweep"}</small>
      <span>Wipers</span>
    </GameButton>}
  </div>;
}
