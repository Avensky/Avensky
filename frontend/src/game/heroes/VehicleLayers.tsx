import { useLayoutEffect, useRef } from "react";
import { entries as allEntries } from "./workshopCatalog";
import { workshopResults, type CatalogPosition, type WorkshopCategory } from "./workshopGroups";
import { VehicleSilhouette } from "./VehicleSilhouette";

const groundTypes = [["cars", "Road"], ["trucks", "Utility"]] as const;
const topTypes = [["ground", "Ground"], ["law", "Law"], ["air", "Air"], ["sea", "Water"]] as const;
const types = [...groundTypes, ...topTypes] as const;
export function VehicleLayers({ catalog, category, position, favorites, onStep, close }: {
  catalog?: typeof allEntries;
  category: WorkshopCategory;
  position: CatalogPosition;
  favorites: readonly string[];
  onStep: (type: WorkshopCategory, next: CatalogPosition, open?:boolean) => void;
  close: () => void;
}) {
  const entries = catalog ?? allEntries;
  const panel = useRef<HTMLDivElement>(null);
  const type = types.find(([key]) => key === category)?.[1];
  const { vehicleClass, group, mode } = position;
  const refinement = category === "cars" ? "Make" : "Size";
  const selected = vehicleClass && mode === refinement ? group : "";
  const ground=position.ground && !type;
  const land=category==="cars"||category==="trucks";
  const level = !type ? ground ? "Ground" : "Vehicle type" : !vehicleClass ? "Class" : refinement;
  const base: CatalogPosition = { query:position.query, access:position.access, favoritesOnly:position.favoritesOnly, group:"", anchor:0, mode:"Class" };
  const nested: CatalogPosition = { ...base, vehicleClass, mode:refinement };
  const browse = (type: WorkshopCategory, next: CatalogPosition) => workshopResults(entries,type,next,null,favorites);
  const families = ground ? groundTypes : topTypes;
  const options = !type ? families.map(([value,label])=>{
    if(value==="ground"){
      const {results}=browse("all",{...base,ground:true});
      return {value,label,count:results.length,example:results[0]};
    }
    const {results}=browse(value,base);
    return {value,label,count:results.length,example:results[0]};
  }) : browse(category,vehicleClass?nested:base).groups.slice(1);
  const scope = vehicleClass?nested:ground?{...base,ground:true}:base;
  const all = browse(category,scope).results.length;
  useLayoutEffect(()=>{
    const menu=panel.current;
    const button=menu?.querySelector<HTMLButtonElement>('[aria-pressed=true], [data-layer-option]:not(:disabled)');
    button?.focus({preventScroll:true});
    if(menu)menu.scrollTop=0;
  },[category,vehicleClass,ground]);
  const back=()=> vehicleClass ? onStep(category,base,true) : land ? onStep("all",{...base,ground:true},true) : type||ground ? onStep("all",base,true) : close();
  return <section className="vehicle-layers" aria-label="Browse vehicles">
    <div className="vehicle-path" data-controller-row>
      <button type="button" data-layer-back aria-label="Back one vehicle layer" onClick={back}>‹</button>
      <button type="button" onClick={()=>onStep("all",base,true)}>Vehicles</button>
      {land && <button type="button" onClick={()=>onStep("all",{...base,ground:true},true)}>Ground</button>}
      {type && <button type="button" onClick={()=>onStep(category,base,true)}>{type}</button>}
      {vehicleClass && <strong>{vehicleClass}</strong>}
    </div>
    <div className="vehicle-layer-title">{level}</div>
    <div ref={panel} className="vehicle-groups" data-controller-grid data-controller-columns={2} role="group" aria-label={level}>
      <div data-controller-row><button type="button" data-layer-option="all" onClick={()=>{
        onStep(category,scope);
      }}><span>↳</span><span>Show all models</span><span>{all}</span></button></div>
      {options.filter(option=>!catalog||option.count).map(({value,label,count,example})=><div key={value} data-controller-row>
        <button type="button" data-layer-option={value} disabled={!count} aria-pressed={selected===value}
          onClick={()=>{
            if(!type && value==="ground")onStep("all",{...base,ground:true},true);
            else if(!type)onStep(value as WorkshopCategory,base,true);
            else if(!vehicleClass)onStep(category,{...nested,vehicleClass:value},true);
            else {onStep(category,{...nested,group:value});}
          }}>
          <VehicleSilhouette example={example}/><span>{label}</span><span>{count}</span>
        </button>
      </div>)}
    </div>
  </section>;
}
