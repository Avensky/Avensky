import { useState, useSyncExternalStore } from "react";
import { saveTires, subscribeRide } from "../../net/rideSetup";
import { compounds, stockTires, tiresFor, type TireSetup } from "../../net/tireSetup";

const notes = {
  road: "Balanced for mixed conditions.",
  rain: "More grip in rain, less on dry roads.",
  track: "More dry grip, less in rain and standing water.",
};

export function TireControls({vehicle}: {vehicle: string}) {
  const tires = useSyncExternalStore(subscribeRide, () => tiresFor(vehicle));
  const [temporary, setTemporary] = useState(false);
  const change = (next: TireSetup) => setTemporary(!saveTires(vehicle,next));
  return <fieldset className="ride-setup">
    <legend>Tires &amp; camber · Practice</legend>
    <div className="ride-presets" data-controller-row>
      {compounds.map(compound=><button type="button" key={compound}
        aria-pressed={tires.compound===compound} onClick={()=>change({...tires,compound})}>
        {compound[0].toUpperCase()+compound.slice(1)}</button>)}
    </div>
    <small>{notes[tires.compound]}</small>
    {(["front","rear"] as const).map(axle=>
      <div key={axle} className="ride-adjust" data-controller-row>
        <span>{axle==="front"?"Front":"Rear"} camber</span>
        <button type="button" aria-label={"Decrease "+axle+" camber"} disabled={tires[axle]<=-2}
          onClick={()=>change({...tires,[axle]:tires[axle]-1})}>−</button>
        <output aria-label={axle+" camber"}>{tires[axle]}°</output>
        <button type="button" aria-label={"Increase "+axle+" camber"} disabled={tires[axle]>=0}
          onClick={()=>change({...tires,[axle]:tires[axle]+1})}>+</button>
      </div>)}
    <small>Negative camber helps loaded tires turn at a small cost to straight-line grip.
      Applies on your next fresh practice spawn. {temporary && "Saved for this session only."}</small>
    <button type="button" data-controller-row className="ride-adjust-toggle"
      onClick={()=>change(stockTires)}>Reset tires &amp; camber</button>
  </fieldset>;
}
