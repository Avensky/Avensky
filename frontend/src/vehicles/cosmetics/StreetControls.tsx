import { PickupBedControls } from "./PickupBedControls";
import { ValleyControls } from "./ValleyControls";
import { KitCard, KitGrid } from "../../game/heroes/KitCard";
import { RimIcon } from "../../game/heroes/WheelStudioPanel";
import { KitThumb, TrialPart, TrialProfile, PickupPropArt } from "./TrialKitArt";
import { pickupEquipment, togglePickupProp } from "./pickupEquipment";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { crewEquipmentUrl } from "./crewEquipment";
import { RaptorProfile } from "./RaptorProfile";
import { singleCabFordId } from "../stagingTestVehicles";
import { centennialPatrolId, crewKit, crewPatrolId, crewPolice, f450PatrolId, fullPatrol, patrolSelected, patrolSlots,
  pickupPatrol, policeStyle, togglePatrolPart, transportId, valleyId } from "./pickupPatrol";
import { borderPatrolLabel, kitLayers, policeEquipmentLabel, streetKitLabel } from "../../game/heroes/vehicleMenuFlow";
import { factoryStreet, pickupBed, streetPackage, streetRims, streetSlots, streetSlotsFor, type StreetLook } from "./streetParts";
import type { useStreetEditor } from "./useStreetParts";

const labels = {
  cooler:"Intercooler", exhaust:"Side exhaust", lowered:"Lowered stance",
  wideRear:"Wide rear tires", cover:"Bed cover", turbos:"V8 twin turbo", aero:"Chin spoiler + skirts",
};
const patrolLabels = { graphics:"Side graphics", lightbar:"Roof lightbar", guard:"Brush guard" };
const policeParts = [["guard","Push bar"],["lightbar","Police lightbar"]] as const;
const rimColor = { factory:"#8292a3", polished:"#dfe4ed", bronze:"#b68158" };
type Editor = NonNullable<ReturnType<typeof useStreetEditor>>;

export function StreetControls({id,look,editor}:{id:string; look:StreetLook; editor:Editor}) {
  if (id===valleyId || id===transportId) return <ValleyControls tactical={id===transportId} look={look} preview={editor.preview}/>;
  const kit = streetPackage(id);
  const patrol = pickupPatrol(id);
  const {parts,paint} = look;
  const update = (patch:Partial<StreetLook["parts"]>) => {
    const next={...parts,...patch};
    // Keep reset state identical in memory and after a JSON round trip.
    if (!next.openBed) delete next.openBed;
    if (!next.removed) delete next.removed;
    editor.preview({...look,parts:next});
  };
  const equipment=pickupEquipment(id);
  const trail=equipment.length>0 && <details name="trial-finish" className="work-print street-kit">
    <summary data-controller-row style={{minHeight:44}}><KitThumb><PickupPropArt slot={equipment[0].slot}/></KitThumb>{kitLayers.trail}</summary>
    <div>
      <KitGrid label={kitLayers.trail}>
        {equipment.map(({slot,title})=>{
          if (parts.openBed && (slot==="rack" || slot==="spare")) {
            const removed=parts.removed?.filter(item=>item!=="rack" && item!==slot);
            return <KitCard key={slot} data-pickup-prop={slot} label={title} badge="+ Shell"
              picture={<PickupPropArt slot={slot}/>} aria-pressed={false}
              onPress={()=>update({openBed:undefined,removed:removed?.length ? removed : undefined})}/>;
          }
          const needsRack=slot==="spare" && parts.removed?.includes("rack");
          return <KitCard key={slot} data-pickup-prop={slot} label={title} badge={needsRack ? "+ Rack" : undefined}
            picture={<PickupPropArt slot={slot}/>} aria-pressed={!needsRack && !parts.removed?.includes(slot)}
            onPress={()=>update({removed:togglePickupProp(parts.removed,slot)})}/>;
        })}
      </KitGrid>
    </div>
  </details>;
  if (!patrol) return trail || null;
  const gear = parts.patrol ?? { graphics:false, lightbar:false, guard:false };
  const desert=id!=="review-tacoma-single-cab";
  const cab=kit ? undefined : id===f450PatrolId ? "rack" : id===centennialPatrolId && !parts.openBed ? "canopy" : "crew";
  const stock=patrol.stock ?? (id===singleCabFordId ? "#979fa8" : cab==="rack" ? "#335469" : "#993d29");
  const samePaint=(other:StreetLook["paint"])=>paint.color===other.color && paint.finish===other.finish;
  const matches=(other:StreetLook)=>samePaint(other.paint) && look.tone===other.tone &&
    parts.landscaping===other.parts.landscaping && parts.rims===other.parts.rims && streetSlots.every(slot=>parts[slot]===other.parts[slot]) &&
    !parts.removed?.length && !patrolSlots.some(slot=>gear[slot]);
  const profile=(color:string,fit:"factory"|"street"|"patrol"="factory")=>
    id===singleCabFordId || id===crewPatrolId
      ? <RaptorProfile crew={id===crewPatrolId} color={color} trim={fit==="factory"?"stock":fit}/>
      : <TrialProfile cab={cab} body="pickup" fit={fit} color={color} desert={desert}/>;
  const full=kit && profile(kit.look.paint.color,"street");
  const marked=profile(patrol.paint.color,"patrol");
  const police=id===crewPatrolId && <RaptorProfile crew color={crewKit.policePaint.color} trim="police"/>;
  return <>
  {trail}
  {id===centennialPatrolId && <PickupBedControls id={id} color={paint.color || stock}
    open={!!parts.openBed} select={open=>update({openBed:open || undefined})}/>}
  {kit && <details name="trial-finish" className="work-print street-kit">
    <summary data-controller-row style={{minHeight:44}}><KitThumb>{full}</KitThumb>{streetKitLabel} · {kit.label}</summary>
    <div>
      <KitGrid label={streetKitLabel}>
        <KitCard label="Full kit" data-street-set={id} picture={full} aria-pressed={matches(kit.look)}
          onPress={()=>editor.preview(kit.look)}/>
        <KitCard label="Factory truck" data-street-reset aria-pressed={matches(factoryStreet)}
          picture={profile(desert?stock:"#154777")}
          onPress={()=>editor.preview(factoryStreet)}/>
        {streetSlotsFor(id).map(slot=><KitCard key={slot} label={labels[slot]} data-street-part={slot}
          picture={<TrialPart part={slot} color={kit.look.paint.color} desert={desert}/>}
          aria-pressed={parts[slot]} onPress={()=>slot==="cover"
            ? editor.preview({...look,parts:pickupBed(parts,"cover")}) : update({[slot]:!parts[slot]})}/>)}
        {id===singleCabFordId && <KitCard label="Landscaping" data-bed-load="landscaping"
          picture={<svg viewBox="0 0 154 76" aria-hidden="true">
            <path d="M67 49L31 8H12M74 49L38 8H25" fill="none" stroke="#aebbc1" strokeWidth="5"/>
            <path d="M50 53L64 37H116L136 49V61H50Z" fill="#a9dc36" stroke="#37562b" strokeWidth="3"/>
            <rect x="73" y="23" width="38" height="19" rx="5" fill="#344147" stroke="#97a49e" strokeWidth="2"/>
            <path d="M78 24H107" stroke="#ff7927" strokeWidth="6"/>
            {[62,124].map(x=><g key={x}><circle cx={x} cy="59" r="13" fill="#121a22" stroke="#667479"/>
              <circle cx={x} cy="59" r="6" fill="#c8d4da"/></g>)}
          </svg>} aria-pressed={!!parts.landscaping}
          onPress={()=>editor.preview({...look,parts:pickupBed(parts,"landscaping")})}/>}
        <KitCard label={kit.label+" paint"} data-street-paint aria-pressed={samePaint(kit.look.paint)}
          picture={profile(kit.look.paint.color)}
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
  {id===crewPatrolId && stagingAssetsEnabled && assetAvailable(crewEquipmentUrl) &&
    <details name="trial-finish" className="work-print street-kit">
      <summary data-controller-row style={{minHeight:44}}>
        <KitThumb>{police}</KitThumb>{policeEquipmentLabel}
      </summary>
      <div>
        <KitGrid label={policeEquipmentLabel}>
          <KitCard label="Police kit" data-police-set={id} picture={police}
            aria-pressed={patrolSlots.every(slot=>patrolSelected(gear,slot,true)) && samePaint(crewKit.policePaint)}
            onPress={()=>editor.preview({...look,paint:crewKit.policePaint,parts:{...parts,patrol:crewPolice}})}/>
          <KitCard label="Remove gear" badge="Keep paint" data-police-clear
            picture={profile(paint.color || stock)} aria-pressed={!patrolSlots.some(slot=>gear[slot])}
            onPress={()=>update({patrol:undefined})}/>
          <KitCard label="Side graphics" data-police-part="graphics"
            picture={<RaptorProfile crew trim="graphics" color={paint.color || stock}/>}
            aria-pressed={patrolSelected(gear,"graphics",true)}
            onPress={()=>update({patrol:togglePatrolPart(gear,"graphics",true)})}/>
          {policeParts.map(([slot,label])=><KitCard key={slot} label={label} data-police-part={slot}
            picture={<TrialPart part={policeStyle[slot]} color={stock}/>}
            aria-pressed={patrolSelected(gear,slot,true)}
            onPress={()=>update({patrol:togglePatrolPart(gear,slot,true)})}/>)}
          <KitCard label="Police paint" data-police-paint picture={profile(crewKit.policePaint.color)}
            aria-pressed={samePaint(crewKit.policePaint)}
            onPress={()=>editor.preview({...look,paint:crewKit.policePaint})}/>
        </KitGrid>
      </div>
    </details>}
  <details name="trial-finish" className="work-print street-kit">
    <summary data-controller-row style={{minHeight:44}}><KitThumb>{marked}</KitThumb>{borderPatrolLabel} · {patrol.label}</summary>
    <div>
      <KitGrid label={borderPatrolLabel}>
        <KitCard label="Patrol kit" data-border-set={id} picture={marked}
          aria-pressed={patrolSlots.every(slot=>patrolSelected(gear,slot)) && samePaint(patrol.paint)}
          onPress={()=>editor.preview({...look,paint:patrol.paint,parts:{...parts,patrol:fullPatrol}})}/>
        <KitCard label="Remove gear" badge="Keep paint" data-border-clear aria-pressed={!patrolSlots.some(slot=>gear[slot])}
          picture={profile(paint.color || patrol.stock || "#a2b3c1")}
          onPress={()=>update({patrol:undefined})}/>
        {patrolSlots.map(slot=><KitCard key={slot} data-border-part={slot} label={patrolLabels[slot]}
          picture={<TrialPart part={slot} color={patrol.paint.color} desert={desert}/>}
          aria-pressed={patrolSelected(gear,slot)} onPress={()=>update({patrol:togglePatrolPart(gear,slot)})}/>)}
        <KitCard label="Patrol paint" data-border-paint aria-pressed={samePaint(patrol.paint)}
          picture={profile(patrol.paint.color)}
          onPress={()=>editor.preview({...look,paint:patrol.paint})}/>
        {!kit && <KitCard label="Factory truck" data-street-reset aria-pressed={matches(factoryStreet)}
          picture={profile(stock)}
          onPress={()=>editor.preview(factoryStreet)}/>}
      </KitGrid>
    </div>
  </details>
  </>;
}

export function StreetActions({editor}:{editor:Editor}) {
  return <div className="street-actions">
    <small role="status">{!editor.canApply ? "Preview only" : editor.pending ? "Preview · Apply to keep changes" :
      editor.session ? "This session only" : "Saved per vehicle on this device"}</small>
    {editor.pending && <div role="group" aria-label="Preview changes" data-controller-row data-controller-columns="2">
      {editor.canApply && <button type="button" className="menu-control" data-street-apply onClick={editor.apply}>Apply</button>}
      <button type="button" className="menu-control" data-street-discard onClick={editor.discard}>Discard</button>
    </div>}
  </div>;
}
