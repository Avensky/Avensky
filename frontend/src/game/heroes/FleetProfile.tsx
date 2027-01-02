import { useState } from "react";
import { useTrialPortraitKey } from "../../vehicles/cosmetics/useTrialPaint";
import { stagingTestVehicles, type StagingTestVehicle } from "../../vehicles/stagingTestVehicles";
import { AMBULANCE_ID } from "../../vehicles/emergency/emergencyLenses";
import { usePatrolPortrait } from "../preview/patrolPortraitStore";
import { RosterPortrait } from "../preview/RosterPortrait";

// Only the original public trial cards have local editor images.
const editorCards = new Set(stagingTestVehicles.map(v => v.id).filter(id => id !== AMBULANCE_ID));

export function FleetPortrait({ craft }: { craft: StagingTestVehicle }) {
  const { id } = craft;
  const [failed, setFailed] = useState<string>();
  const key = useTrialPortraitKey(id);
  const portrait = usePatrolPortrait(s => key && s.keys[id] === key ? s.fleet[id] : undefined);
  return <span className="fleet-portrait" aria-hidden="true">
    <RosterPortrait key={id} id={id} localSrc={editorCards.has(id) ? `/images/fleet/${id}.webp` : undefined}
      customSrc={portrait !== failed ? portrait : undefined} onCustomError={setFailed}
      fallback={craft.label.slice(0, 2).toUpperCase()} />
  </span>;
}
