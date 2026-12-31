import { fullPatrol, patrolSlots, pickupPatrol } from "./pickupPatrol";
import { borderPatrolLabel, streetKitLabel } from "../../game/heroes/vehicleMenuFlow";
import { factoryStreet, streetPackage, streetRims, streetSlotsFor, type StreetLook } from "./streetParts";
import type { useStreetEditor } from "./useStreetParts";

const labels = {
  cooler:"Intercooler", exhaust:"Side exhaust", lowered:"Lowered stance",
  wideRear:"Wide rear tires", cover:"Bed cover", turbos:"V8 twin turbo", aero:"Chin spoiler + skirts",
};
const patrolLabels = { graphics:"Side graphics", lightbar:"Roof lightbar", guard:"Brush guard" };
type Editor = NonNullable<ReturnType<typeof useStreetEditor>>;

export function StreetControls({id,look,editor}:{id:string; look:StreetLook; editor:Editor}) {
  const kit = streetPackage(id);
  const patrol = pickupPatrol(id);
  if (!kit || !patrol) return null;
  const {parts,paint} = look;
  const update = (patch:Partial<StreetLook["parts"]>) => editor.preview({...look,parts:{...parts,...patch}});
  const gear = parts.patrol ?? { graphics:false, lightbar:false, guard:false };
  return <>
  <details name="trial-finish" className="work-print street-kit">
    <summary>{streetKitLabel} · {kit.label}</summary>
    <div>
      <div role="group" aria-label={streetKitLabel} data-controller-row data-controller-columns="2">
        <button type="button" className="menu-control" data-street-set={id}
          onClick={()=>editor.preview(kit.look)}>Full kit</button>
        <button type="button" className="menu-control" data-street-reset
          onClick={()=>editor.preview(factoryStreet)}>Factory truck</button>
        {streetSlotsFor(id).map(slot=>
          <button type="button" className="menu-control" key={slot} data-street-part={slot}
            style={slot==="aero" ? {gridColumn:"1 / -1"} : undefined}
            aria-pressed={parts[slot]} onClick={()=>update({[slot]:!parts[slot]})}>
            {labels[slot]}{parts[slot] && <span aria-hidden="true"> ✓</span>}
          </button>)}
      </div>
      <label>Rim finish
        <select value={parts.rims} onChange={e=>update({rims:e.target.value as StreetLook["parts"]["rims"]})}>
          {streetRims.map(rim=><option key={rim} value={rim}>{rim[0].toUpperCase()+rim.slice(1)}</option>)}
        </select>
      </label>
      <button type="button" className="menu-control" data-street-paint
        aria-pressed={paint.color===kit.look.paint.color && paint.finish===kit.look.paint.finish}
        onClick={()=>editor.preview({...look,paint:kit.look.paint})}>
        <i aria-hidden="true" style={{background:kit.look.paint.color}}/>{kit.label} paint
      </button>
      <small>Use Body paint to change the color and finish. These options keep the original driving physics.</small>
    </div>
  </details>
  <details name="trial-finish" className="work-print street-kit">
    <summary>{borderPatrolLabel} · {patrol.label}</summary>
    <div>
      <div role="group" aria-label={borderPatrolLabel} data-controller-row data-controller-columns="2">
        <button type="button" className="menu-control" data-border-set={id}
          onClick={()=>editor.preview({...look, paint:patrol.paint, parts:{...parts,patrol:fullPatrol}})}>
          Patrol kit
        </button>
        <button type="button" className="menu-control" data-border-clear
          onClick={()=>update({patrol:undefined})}>Remove gear</button>
        {patrolSlots.map(slot=>
          <button key={slot} type="button" className="menu-control" data-border-part={slot}
            aria-pressed={gear[slot]} onClick={()=>update({patrol:{...gear,[slot]:!gear[slot]}})}>
            {patrolLabels[slot]}{gear[slot] && <span aria-hidden="true"> ✓</span>}
          </button>)}
        <button type="button" className="menu-control" data-border-paint
          aria-pressed={paint.color===patrol.paint.color && paint.finish===patrol.paint.finish}
          onClick={()=>editor.preview({...look,paint:patrol.paint})}>
          <i aria-hidden="true" style={{background:patrol.paint.color}}/>Patrol paint
        </button>
      </div>
      <small>Remove gear keeps the paint. Use Body paint to change it. Patrol equipment is cosmetic.</small>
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
