import { useState, useSyncExternalStore } from "react";
import { garageSpec, subscribeGarageSpecs } from "../../net/garageSpecs";
import { chassisId, roadHeightMM } from "../../net/suspensionKits";
import { hasChassisOffsets, observeTune, resetChassisPreview, savedTune } from "../../vehicles/tuning/store";
import { applyRoadSetup, checkRoadSetup, factoryChassisStages, fittedSetting, rideFor, roadSetups,
  saveTires, subscribeRide, type RoadSetup } from "../../net/rideSetup";
import { compounds, stockTires, supportsCamber, tiresFor, type TireSetup } from "../../net/tireSetup";

const notes = {
  road: "Balanced for mixed conditions.",
  "all-terrain": "More grip and less rolling resistance on dirt, sand, mud and grass. Road grip stays at factory level.",
  rain: "More grip in rain, less on dry roads.",
  track: "More dry grip, less in rain and standing water.",
};

type Props = {
  vehicle: string;
  stages?: Record<string, number>;
  onStagesChange?: (stages: Record<string, number>) => void;
};

export function TireControls({vehicle, stages = {}, onStagesChange}: Props) {
  const trial = vehicle === "stage-supra-1998";
  const camber = supportsCamber(vehicle);
  const spec = useSyncExternalStore(subscribeGarageSpecs, () => garageSpec(chassisId(vehicle)));
  const ride = useSyncExternalStore(subscribeRide, () => rideFor(vehicle));
  const fitted = useSyncExternalStore(subscribeRide, () => fittedSetting(vehicle));
  const height = roadHeightMM(vehicle, fitted, ride);
  const offsets = useSyncExternalStore(observeTune, () => !trial && hasChassisOffsets(savedTune(vehicle)));
  const tires = useSyncExternalStore(subscribeRide, () => tiresFor(vehicle));
  const [temporary, setTemporary] = useState(false);
  const change = (next: TireSetup) => setTemporary(!saveTires(vehicle,next));
  const { stockRubber, stockSuspension, preset } = checkRoadSetup(ride, tires, stages, offsets);
  const select = (key: RoadSetup) => {
    let saved = true;
    if (key === "factory") {
      if (stages.tires || stages.suspension) onStagesChange?.(factoryChassisStages(stages));
      if (offsets) saved = resetChassisPreview(vehicle);
    }
    setTemporary(!applyRoadSetup(vehicle, key) || !saved);
  };
  return <fieldset className="ride-setup">
    <legend>Road setup · {trial ? "Fleet trial" : "Practice"}</legend>
    <small role="status">
      {preset ? roadSetups[preset].label : "Custom"} · Tires {stockRubber ? "stock" : "tuned"} · Suspension {stockSuspension ? "stock" : "tuned"}
      {offsets && " · Custom preview offsets"}
    </small>
    {spec && <small>Factory {spec.at ? "all-terrain" : "road"} tires
      {typeof spec.radius === "number" && spec.radius > 0 && Number.isFinite(spec.radius) &&
        ` · ${Math.round(spec.radius * 2000)} mm rolling diameter`} · {spec.sag} mm sag · {spec.clearance} mm clearance</small>}
    {!stockSuspension && <small>
      Driving height {height === 0 ? "at stock" : `${Math.abs(height)} mm ${height < 0 ? "below" : "above"} stock`}
      {height > ride.height * 10 && (!fitted || fitted === "sport") && " (limited by wheel clearance)"}
      {ride.spring !== 0 && ` · Springs ${ride.spring > 0 ? "+" : ""}${ride.spring * 10}%`}
    </small>}
    <div className="ride-presets" data-controller-row>
      {(Object.keys(roadSetups) as RoadSetup[]).map(key =>
        <button type="button" key={key} aria-pressed={preset === key}
          onClick={() => select(key)}>{roadSetups[key].label}</button>)}
    </div>
    <small>Wet pairs rain tires with stock ride settings. Dry pairs track tires with Sport springs.
      {(!!stages.tires || !!stages.suspension || offsets) && " Factory also resets tire and suspension stages and chassis preview offsets."}</small>
    <div className="ride-presets" data-controller-row data-controller-columns="2">
      {compounds.map(compound=><button type="button" key={compound}
        aria-pressed={tires.compound===compound} onClick={()=>change({...tires,compound})}>
        {compound === "road" && spec?.at ? "Factory A/T" : compound[0].toUpperCase()+compound.slice(1)}</button>)}
    </div>
    <small>{notes[tires.compound === "road" && spec?.at ? "all-terrain" : tires.compound]}</small>
    {camber && (["front","rear"] as const).map(axle=>
      <div key={axle} className="ride-adjust" data-controller-row>
        <span>{axle==="front"?"Front":"Rear"} camber</span>
        <button type="button" aria-label={"Decrease "+axle+" camber"} disabled={tires[axle]<=-2}
          onClick={()=>change({...tires,[axle]:tires[axle]-1})}>−</button>
        <output aria-label={axle+" camber"}>{tires[axle]}°</output>
        <button type="button" aria-label={"Increase "+axle+" camber"} disabled={tires[axle]>=0}
          onClick={()=>change({...tires,[axle]:tires[axle]+1})}>+</button>
      </div>)}
    <small>{camber && "Negative camber helps in turns at a small cost to straight-line grip. "}
      {trial ? "Switch vehicles and return for a fresh fleet spawn." : vehicle === "brz"
        ? "Free Drive uses all-terrain tires and Rally or Baja suspension on a fresh departure. Other tuning applies in practice."
        : "Applies on your next fresh practice spawn."}
      {temporary && " Saved for this session only."}</small>
    <button type="button" data-controller-row className="ride-adjust-toggle"
      onClick={()=>change(stockTires)}>Reset tires{camber && " & camber"}</button>
  </fieldset>;
}
