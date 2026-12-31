import { streetKitLabel } from "../../game/heroes/vehicleMenuFlow";
import { factoryStreet, streetPackage, streetRims, streetSlotsFor, type StreetLook } from "./streetParts";
import type { useStreetEditor } from "./useStreetParts";

const labels = {
  cooler:"Intercooler", exhaust:"Side exhaust", lowered:"Lowered stance",
  wideRear:"Wide rear tires", cover:"Bed cover", turbos:"V8 twin turbo", aero:"Chin spoiler + skirts",
};
type Editor = NonNullable<ReturnType<typeof useStreetEditor>>;

export function StreetControls({id,look,editor}:{id:string; look:StreetLook; editor:Editor}) {
  const kit = streetPackage(id);
  if (!kit) return null;
  const {parts,paint} = look;
  const update = (patch:Partial<StreetLook["parts"]>) => editor.preview({...look,parts:{...parts,...patch}});
  return <details name="trial-finish" className="work-print street-kit">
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
  </details>;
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
