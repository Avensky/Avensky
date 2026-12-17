import { memo } from "react";
import { useBrzActions } from "../../vehicles/cockpit/brzActions";
import { CockpitAction } from "./CockpitAction";
import { RadioDial } from "./RadioDial";

export const BrzDashboardActions = memo(function BrzDashboardActions() {
  const controls = useBrzActions(s => s.controls);
  return <>{controls.map(({ action, bind, available }) => (
    <div key={action.id} ref={bind} data-brz-control={action.id} className="world-cockpit-target">
      {action.turn
        ? <RadioDial kind={action.id === "brz-volume" ? "volume" : "track"} native control={action} available={available} />
        : <CockpitAction aria-label={action.label} aria-description={action.description} available={available}
          onActivate={action.activate} onActivateHeld={action.activateHeld} />}
    </div>
  ))}</>;
});
