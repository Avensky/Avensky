import { useLayoutEffect, useState } from "react";
import { GameButton } from "../../components/GameButton";
import { KitCard, KitGrid } from "../../game/heroes/KitCard";
import { pickupBedLabel } from "../../game/heroes/vehicleMenuFlow";
import { useWorkEquipment } from "../../game/heroes/workEquipmentStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { KitThumb, TrialProfile } from "./TrialKitArt";

type Props = { id: string; color: string; open: boolean; select: (open: boolean) => void };

export function PickupBedControls({ id, color, open, select }: Props) {
  const command = useWorkEquipment(s => s.command?.id === id ? s.command : undefined);
  const reduced = usePreferencesStore(s => s.reducedMotion);
  const [position, setPosition] = useState(0);
  useLayoutEffect(() => {
    setPosition(0);
    return () => command?.move(0,true);
  }, [command, open]);
  const picture = (bare: boolean) =>
    <TrialProfile body="pickup" cab={bare ? "crew" : "canopy"} fit="factory" color={color}/>;
  const stops = command?.stops.filter(stop => !open || stop.at === 0 || stop.at === 1);
  return <details name="trial-finish" className="work-print street-kit" data-bed-options>
    <summary data-controller-row style={{minHeight:44}}><KitThumb>{picture(open)}</KitThumb>{pickupBedLabel}</summary>
    <div>
      <KitGrid label={pickupBedLabel}>
        <KitCard data-bed="camper" label="Camper shell" picture={picture(false)}
          aria-pressed={!open} onPress={()=>select(false)}/>
        <KitCard data-bed="open" label="Open bed" picture={picture(true)} badge="Stow rack"
          aria-pressed={open} onPress={()=>select(true)}/>
      </KitGrid>
      {command && stops && <div data-controller-row role="group" aria-label="Preview bed access"
        style={{display:"grid",gridTemplateColumns:"repeat("+stops.length+",minmax(0,1fr))",gap:4}}>
        {stops.map(stop => <GameButton key={stop.at} variant="secondary" selected={position===stop.at}
          style={{minHeight:44,whiteSpace:"normal"}} aria-pressed={position===stop.at}
          onPress={()=>{ command.move(stop.at,reduced); setPosition(stop.at); }}>{stop.name}</GameButton>)}
      </div>}
    </div>
  </details>;
}
