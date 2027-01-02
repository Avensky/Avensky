import { useLayoutEffect, useState } from "react";
import { GameButton } from "../../components/GameButton";
import { KitCard, KitGrid } from "../../game/heroes/KitCard";
import { kitLayers } from "../../game/heroes/vehicleMenuFlow";
import { useWorkEquipment } from "../../game/heroes/workEquipmentStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { KitThumb, TrialProfile } from "./TrialKitArt";

type Props = { id: string; color: string; open: boolean; select: (open: boolean) => void };

type Command = NonNullable<ReturnType<typeof useWorkEquipment.getState>["command"]>;

function BedAccess({ command, open }: { command: Command; open: boolean }) {
  const reduced = usePreferencesStore(s => s.reducedMotion);
  const [choice, choose] = useState<{ owner: Command; at: number }>();
  const position = choice?.owner === command ? choice.at : 0;
  useLayoutEffect(() => () => command.move(0, true), [command]);
  const stops = command.stops.filter(stop => !open || stop.at === 0 || stop.at === 1);
  return <div data-controller-row role="group" aria-label="Preview bed access"
    style={{display:"grid",gridTemplateColumns:"repeat("+stops.length+",minmax(0,1fr))",gap:4}}>
    {stops.map(stop => <GameButton key={stop.at} variant="secondary" selected={position===stop.at}
      style={{minHeight:44,whiteSpace:"normal"}} aria-pressed={position===stop.at}
      onPress={()=>{ command.move(stop.at,reduced); choose({owner:command,at:stop.at}); }}>{stop.name}</GameButton>)}
  </div>;
}

export function PickupBedControls({ id, color, open, select }: Props) {
  const command = useWorkEquipment(s => s.command?.id === id ? s.command : undefined);
  const picture = (bare: boolean) =>
    <TrialProfile body="pickup" cab={bare ? "crew" : "canopy"} fit="factory" color={color}/>;
  return <details name="trial-finish" className="work-print street-kit" data-bed-options>
    <summary data-controller-row style={{minHeight:44}}><KitThumb>{picture(open)}</KitThumb>{kitLayers.bed}</summary>
    <div>
      <KitGrid label={kitLayers.bed}>
        <KitCard data-bed="camper" label="Camper shell" picture={picture(false)}
          aria-pressed={!open} onPress={()=>select(false)}/>
        <KitCard data-bed="open" label="Open bed" picture={picture(true)} badge="Stow rack"
          aria-pressed={open} onPress={()=>select(true)}/>
      </KitGrid>
      {command && <BedAccess key={open ? "bare" : "camper"} command={command} open={open}/>}
    </div>
  </details>;
}
