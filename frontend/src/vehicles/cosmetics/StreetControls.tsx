import { KitCard, KitGrid } from "../../game/heroes/KitCard";
import { RimIcon } from "../../game/heroes/WheelStudioPanel";
import { KitThumb, TrialPart, TrialProfile } from "./TrialKitArt";
import { f450PatrolId, fullPatrol, patrolSlots, pickupPatrol } from "./pickupPatrol";
import { borderPatrolLabel, streetKitLabel } from "../../game/heroes/vehicleMenuFlow";
import { factoryStreet, streetPackage, streetRims, streetSlots, streetSlotsFor, type StreetLook } from "./streetParts";
import type { useStreetEditor } from "./useStreetParts";

const labels = {
  cooler:"Intercooler", exhaust:"Side exhaust", lowered:"Lowered stance",
  wideRear:"Wide rear tires", cover:"Bed cover", turbos:"V8 twin turbo", aero:"Chin spoiler + skirts",
};
const patrolLabels = { graphics:"Side graphics", lightbar:"Roof lightbar", guard:"Brush guard" };
const rimColor = { factory:"#8292a3", polished:"#dfe4ed", bronze:"#b68158" };
type Editor = NonNullable<ReturnType<typeof useStreetEditor>>;

export function StreetControls({id,look,editor}:{id:string; look:StreetLook; editor:Editor}) {
  const kit = streetPackage(id);
  const patrol = pickupPatrol(id);
  if (!patrol) return null;
  const {parts,paint} = look;
  const update = (patch:Partial<StreetLook["parts"]>) => editor.preview({...look,parts:{...parts,...patch}});
  const gear = parts.patrol ?? { graphics:false, lightbar:false, guard:false };
  const desert=id!=="review-tacoma-single-cab";
  const cab=kit ? undefined : id===f450PatrolId ? "rack" : "crew";
  const samePaint=(other:StreetLook["paint"])=>paint.color===other.color && paint.finish===other.finish;
  const matches=(other:StreetLook)=>samePaint(other.paint) && look.tone===other.tone &&
    parts.rims===other.parts.rims && streetSlots.every(slot=>parts[slot]===other.parts[slot]) &&
    !patrolSlots.some(slot=>gear[slot]);
  const full=kit && <TrialProfile body="pickup" fit="street" color={kit.look.paint.color} desert={desert}/>;
  const marked=<TrialProfile cab={cab} body="pickup" fit="patrol" color={patrol.paint.color} desert={desert}/>;
  return <>
  {kit && <details name="trial-finish" className="work-print street-kit">
    <summary style={{minHeight:44}}><KitThumb>{full}</KitThumb>{streetKitLabel} · {kit.label}</summary>
    <div>
      <KitGrid label={streetKitLabel}>
        <KitCard label="Full kit" data-street-set={id} picture={full} aria-pressed={matches(kit.look)}
          onPress={()=>editor.preview(kit.look)}/>
        <KitCard label="Factory truck" data-street-reset aria-pressed={matches(factoryStreet)}
          picture={<TrialProfile body="pickup" fit="factory" color={desert?"#989da4":"#154777"}/>}
          onPress={()=>editor.preview(factoryStreet)}/>
        {streetSlotsFor(id).map(slot=><KitCard key={slot} label={labels[slot]} data-street-part={slot}
          picture={<TrialPart part={slot} color={kit.look.paint.color} desert={desert}/>}
          aria-pressed={parts[slot]} onPress={()=>update({[slot]:!parts[slot]})}/>)}
        <KitCard label={kit.label+" paint"} data-street-paint aria-pressed={samePaint(kit.look.paint)}
          picture={<TrialProfile body="pickup" fit="factory" color={kit.look.paint.color}/>}
          onPress={()=>editor.preview({...look,paint:kit.look.paint})}/>
      </KitGrid>
      <div className="panel-color-title">Rim finish</div>
      <KitGrid label="Rim finish">
        {streetRims.map(rim=><KitCard key={rim} data-street-rim={rim} label={rim[0].toUpperCase()+rim.slice(1)}
          picture={<RimIcon id="bead" color={rimColor[rim]}/>} aria-pressed={parts.rims===rim}
          onPress={()=>update({rims:rim})}/>)}
      </KitGrid>
    </div>
  </details>}
  <details name="trial-finish" className="work-print street-kit">
    <summary style={{minHeight:44}}><KitThumb>{marked}</KitThumb>{borderPatrolLabel} · {patrol.label}</summary>
    <div>
      <KitGrid label={borderPatrolLabel}>
        <KitCard label="Patrol kit" data-border-set={id} picture={marked}
          aria-pressed={patrolSlots.every(slot=>gear[slot]) && samePaint(patrol.paint)}
          onPress={()=>editor.preview({...look,paint:patrol.paint,parts:{...parts,patrol:fullPatrol}})}/>
        <KitCard label="Remove gear" badge="Keep paint" data-border-clear aria-pressed={!patrolSlots.some(slot=>gear[slot])}
          picture={<TrialProfile cab={cab} body="pickup" fit="factory" color={paint.color || "#a2b3c1"}/>}
          onPress={()=>update({patrol:undefined})}/>
        {patrolSlots.map(slot=><KitCard key={slot} data-border-part={slot} label={patrolLabels[slot]}
          picture={<TrialPart part={slot} color={patrol.paint.color} desert={desert}/>}
          aria-pressed={gear[slot]} onPress={()=>update({patrol:{...gear,[slot]:!gear[slot]}})}/>)}
        <KitCard label="Patrol paint" data-border-paint aria-pressed={samePaint(patrol.paint)}
          picture={<TrialProfile cab={cab} body="pickup" fit="factory" color={patrol.paint.color}/>}
          onPress={()=>editor.preview({...look,paint:patrol.paint})}/>
        {!kit && <KitCard label="Factory truck" data-street-reset aria-pressed={matches(factoryStreet)}
          picture={<TrialProfile cab={cab} body="pickup" fit="factory" color={cab==="rack"?"#335469":"#993d29"}/>}
          onPress={()=>editor.preview(factoryStreet)}/>}
      </KitGrid>
    </div>
  </details>
  </>;
}

export function StreetActions({editor}:{editor:Editor}) {
  return <div className="street-actions">
    <small role="status">{!editor.canApply ? "Preview only" : editor.pending ? "Preview · Apply to keep changes" :
      editor.session ? "This session only" : "Saved per truck on this device"}</small>
    {editor.pending && <div role="group" aria-label="Preview changes" data-controller-row data-controller-columns="2">
      {editor.canApply && <button type="button" className="menu-control" data-street-apply onClick={editor.apply}>Apply</button>}
      <button type="button" className="menu-control" data-street-discard onClick={editor.discard}>Discard</button>
    </div>}
  </div>;
}
