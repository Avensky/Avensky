import { useLayoutEffect, useRef } from "react";
import type { VehicleFilter } from "../alpha/vehicleDirectory";
import { entries } from "./workshopCatalog";
import { workshopResults, type CatalogPosition } from "./workshopGroups";
import { VehicleSilhouette } from "./VehicleSilhouette";

const types = [
  ["cars", "Road"], ["trucks", "Utility"], ["air", "Air"], ["sea", "Water"],
] as const;
export function VehicleLayers({ category, position, onStep, close }: {
  category: VehicleFilter;
  position: CatalogPosition;
  onStep: (type: VehicleFilter, next: CatalogPosition, open?:boolean) => void;
  close: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const type = types.find(([key]) => key === category)?.[1];
  const { vehicleClass, group, mode } = position;
  const refinement = category === "cars" ? "Make" : "Size";
  const selected = vehicleClass && mode === refinement ? group : "";
  const level = !type ? "Vehicle type" : !vehicleClass ? "Class" : refinement;
  const base: CatalogPosition = { query:position.query, access:position.access, group:"", anchor:0, mode:"Class" };
  const nested: CatalogPosition = { ...base, vehicleClass, mode:refinement };
  const options = !type ? types.map(([value,label])=>{
    const {results}=workshopResults(entries,value,base);
    return {value,label,count:results.length,example:results[0]};
  }) : workshopResults(entries,category,vehicleClass?nested:base).groups.slice(1);
  const all = workshopResults(entries,category,vehicleClass?nested:base).results.length;
  useLayoutEffect(()=>{
    const menu=panel.current;
    const button=menu?.querySelector<HTMLButtonElement>('[aria-pressed=true], [data-layer-option]:not(:disabled)');
    button?.focus({preventScroll:true});
    if(menu)menu.scrollTop=0;
  },[category,vehicleClass]);
  const back=()=> vehicleClass ? onStep(category,base,true) : type ? onStep("all",base,true) : close();
  return <section className="vehicle-layers" aria-label="Browse vehicles">
    <div className="vehicle-path" data-controller-row>
      <button type="button" data-layer-back aria-label="Back one vehicle layer" onClick={back}>‹</button>
      <button type="button" onClick={()=>onStep("all",base,true)}>Vehicles</button>
      {type && <button type="button" onClick={()=>onStep(category,base,true)}>{type}</button>}
      {vehicleClass && <strong>{vehicleClass}</strong>}
    </div>
    <div className="vehicle-layer-title">{level}</div>
    <div ref={panel} className="vehicle-groups" role="group" aria-label={level}>
      <div data-controller-row><button type="button" data-layer-option="all" onClick={()=>{
        onStep(category,vehicleClass?nested:base);
      }}><span>↳</span><span>Show all models</span><span>{all}</span></button></div>
      {options.map(({value,label,count,example})=><div key={value} data-controller-row>
        <button type="button" data-layer-option={value} disabled={!count} aria-pressed={selected===value}
          onClick={()=>{
            if(!type)onStep(value as VehicleFilter,base,true);
            else if(!vehicleClass)onStep(category,{...nested,vehicleClass:value},true);
            else {onStep(category,{...nested,group:value});}
          }}>
          <VehicleSilhouette example={example}/><span>{label}</span><span>{count}</span>
        </button>
      </div>)}
    </div>
  </section>;
}
