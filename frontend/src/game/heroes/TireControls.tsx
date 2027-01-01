import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { garageSpec, subscribeGarageSpecs } from "../../net/garageSpecs";
import { chassisId, roadHeightMM, supportsFleetSetup } from "../../net/suspensionKits";
import { hasChassisOffsets, observeTune, resetChassisPreview, savedTune } from "../../vehicles/tuning/store";
import { applyRoadSetup, checkRoadSetup, factoryChassisStages, fittedSetting, rideFor, roadSetups,
  saveTires, subscribeRide, type RoadSetup } from "../../net/rideSetup";
import { compounds, stockTires, supportsCamber, tireSteps, tiresFor, type TireAdjustment, type TireSetup } from "../../net/tireSetup";

import { KitCard, KitGrid } from "./KitCard";
import { RideControls } from "./RideControls";
import { RideArt, TireArt, TireSizeArt } from "./RunningGearArt";
import "./runningGear.css";

const labels = {road:"Road", rain:"Rain", track:"Track", "all-terrain":"All-terrain", mud:"Mud"};
const sections = {sets:"Road setups", tires:"Compounds", contact:"Tire tuning", ride:"Suspension"};
type Layer = keyof typeof sections;

// The stock compound already uses A/T on factory trail vehicles.
const factoryTrail = new Set(["sierra","fortuner","landcruiser","review-tacoma-baja",
  "review-tacoma-baja-sprint","review-tacoma-single-cab","review-cars3-ford-f-150-raptor","review-strand-rescue-08",
  "review-f450-platinum","review-cars3-2021-ram-1500-trx",
  "review-tactical-44","review-valley-32","review-lightbody-85","review-colorado-z71","review-silverado-centennial","review-f150-raptor-crew"]);
const notes = {
  mud: "Deep lugs for soft ground.",
  road: "Balanced for mixed conditions.",
  "all-terrain": "More grip and less rolling resistance on dirt, sand, mud and grass. Road grip stays at factory level.",
  rain: "More grip in rain, less on dry roads.",
  track: "More dry grip, less in rain and standing water.",
};

type Props = {
  vehicle: string;
  speedUnit?: "mph" | "kmh";
  stages?: Record<string, number>;
  onStagesChange?: (stages: Record<string, number>) => void;
};

export function TireControls({vehicle, speedUnit="mph", stages = {}, onStagesChange}: Props) {
  const trial = supportsFleetSetup(vehicle);
  const camber = supportsCamber(vehicle);
  const spec = useSyncExternalStore(subscribeGarageSpecs, () => garageSpec(chassisId(vehicle)));
  const ride = useSyncExternalStore(subscribeRide, () => rideFor(vehicle));
  const fitted = useSyncExternalStore(subscribeRide, () => fittedSetting(vehicle));
  const height = roadHeightMM(vehicle, fitted, ride);
  const offsets = useSyncExternalStore(observeTune, () => !trial && hasChassisOffsets(savedTune(vehicle)));
  const tires = useSyncExternalStore(subscribeRide, () => tiresFor(vehicle));
  const at = spec?.at ?? factoryTrail.has(vehicle);
  const compound = tires.compound === "road" && at ? "all-terrain" : tires.compound;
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
  const [layer, setLayer] = useState<Layer|null>(null);
  const root = useRef<HTMLDivElement>(null);
  const previous = useRef<Layer|null>(null);
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = layer;
    if (!layer && !last) return;
    const button = root.current?.querySelector<HTMLButtonElement>(layer ? "[data-gear-back]" : "[data-gear-layer="+last+"]");
    button?.focus({preventScroll:true});
    button?.scrollIntoView?.({block:"nearest"});
  },[layer]);
  return <div ref={root} className="running-gear">
    {!layer ? <>
      <KitGrid label="Tires and suspension">
        {(Object.keys(sections) as Layer[]).map(key=>
          <KitCard key={key} data-gear-layer={key} label={sections[key]} onPress={()=>setLayer(key)}
            picture={key==="contact" ? <TireSizeArt tires={tires}/> : key==="tires" ? <TireArt compound={compound}/>
              : key==="sets" ? <RideArt preset="Circuit"/> : <RideArt preset="Baja"/>}
            badge={key==="sets" ? (preset ? roadSetups[preset].label : "Custom") :
              key==="tires" ? labels[compound] : key==="contact" ? (stockRubber?"Stock":"Tuned") :
              stockSuspension ? "Stock" : (height>0?"+":"")+height+" mm"}/>)}
      </KitGrid>
      <small>Applies on the next fresh drive. A car already out keeps its setup.</small>
    </> : <>
      <button data-gear-back type="button" className="ride-adjust-toggle" aria-label="Back to tire and suspension choices"
        data-controller-row onClick={()=>setLayer(null)}>‹ {sections[layer]}</button>
      {layer === "ride" ? <RideControls vehicle={vehicle} speedUnit={speedUnit}/> : <div className="ride-setup">
        {layer==="sets" && <>
          <KitGrid label="Road setups">
            {(Object.keys(roadSetups) as RoadSetup[]).map(key=>{
              const item = roadSetups[key];
              return <KitCard key={key} label={item.label} data-road-setup={key} onPress={()=>select(key)}
                picture={<TireArt compound={key==="factory" && at ? "all-terrain" : item.compound}/>}
                badge={key==="sport"?"Sport springs":"Stock ride"} aria-pressed={preset===key} fitted={preset===key}/>;
            })}
          </KitGrid>
          {spec && <small>Factory · {spec.at ? "All-terrain" : "Road"} · {spec.sag} mm sag · {spec.clearance} mm clearance</small>}
          {(!!stages.tires || !!stages.suspension || offsets) && <small>Factory also resets tire and suspension stages and chassis preview offsets.</small>}
        </>}
        {layer==="tires" && <>
          <KitGrid label="Tire compound">
            {compounds.filter(key=>!at || key!=="all-terrain").map(key=>{
              const type = key==="road" && at ? "all-terrain" : key;
              return <KitCard key={key} data-compound={type} label={key==="road" && at ? "Factory A/T" : labels[key]}
                picture={<TireArt compound={type}/>} aria-pressed={compound===type} fitted={compound===type}
                onPress={()=>change({...tires,compound:key})}/>;
            })}
          </KitGrid>
          <small role="status">{notes[compound]}</small>
        </>}
        {layer==="contact" && <>
          <div className="tire-size"><TireSizeArt tires={tires}/></div>
          {(Object.keys(tireSteps) as TireAdjustment[]).map(key=>{
            const step=tires[key] ?? 0;
            const name={width:"Width",sidewall:"Sidewall",pressure:"Pressure"}[key];
            return <div key={key} className="ride-adjust" data-controller-row>
              <span>{name}</span>
              <button type="button" aria-label={"Decrease "+key} disabled={step<=-2}
                onClick={()=>change({...tires,[key]:step-1})}>−</button>
              <output aria-label={name}>{100+step*tireSteps[key]}%</output>
              <button type="button" aria-label={"Increase "+key} disabled={step>=2}
                onClick={()=>change({...tires,[key]:step+1})}>+</button>
            </div>;
          })}
          {camber && (["front","rear"] as const).map(axle=>
            <div key={axle} className="ride-adjust" data-controller-row>
              <span>{axle==="front"?"Front":"Rear"} camber</span>
              <button type="button" aria-label={"Decrease "+axle+" camber"} disabled={tires[axle]<=-2}
                onClick={()=>change({...tires,[axle]:tires[axle]-1})}>−</button>
              <output aria-label={axle+" camber"}>{tires[axle]}°</output>
              <button type="button" aria-label={"Increase "+axle+" camber"} disabled={tires[axle]>=0}
                onClick={()=>change({...tires,[axle]:tires[axle]+1})}>+</button>
            </div>)}
          <small>Relative to factory. Rolling diameter stays fixed{spec?.radius ? " at "+Math.round(spec.radius*2000)+" mm":""}.</small>
          <button type="button" data-controller-row className="ride-adjust-toggle"
            onClick={()=>change(stockTires)}>Reset tires{camber && " & camber"}</button>
        </>}
      </div>}
    </>}
    {temporary && <small role="status">Saved for this session only.</small>}
  </div>;
}
