import { VehicleLayers } from "./VehicleLayers";
import { GameButton } from "../../components/GameButton";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { HeroPortrait } from "../alpha/HeroPortrait";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import {allowFleetFiles, fleetRevision, openFleetFiles, subscribeFleetFiles} from "./normalizedFleet";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ACCESS_LABELS, type VehicleEntry } from "../alpha/vehicleDirectory";
import { buildLabel, fleetFamilyId, fleetFamilyLabel } from "../../vehicles/fleetFamilies";
import type { BuildOffer } from "./garageBuilds";
import { ae86Installed } from "../../vehicles/ae86Installed";
import { entries as allEntries, workshopBuilds } from "./workshopCatalog";
import { FleetPortrait } from "./FleetProfile";
import { favoriteVehicleId, lawClass, workshopResults, type WorkshopCategory, type GroupMode, type CatalogPosition } from "./workshopGroups";
import { VehicleSilhouette } from "./VehicleSilhouette";

// Reserve room for both paging arrows and safe insets. Store the index,
// then keep that car in view when the phone rotates.
function stripCapacity() {
  return Math.min(6, Math.max(2, Math.floor((window.innerWidth - 112) / 112)));
}
function subscribeWidth(listener: () => void) {
  window.addEventListener("resize", listener);
  return () => window.removeEventListener("resize", listener);
}

function CatalogFilter({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: { value: string; label: string; count: number }[];
  onChange: (value: string) => void;
}) {
  // Each select has its own controller row. Left/right changes the current value.
  return <label className="vehicle-filter" data-controller-row data-active={Boolean(value)}>
    <select aria-label={label} value={value} onChange={event => onChange(event.currentTarget.value)}>
      {options.map(option => <option key={option.value} value={option.value}>
        {option.label} ({option.count})
      </option>)}
    </select>
    <svg aria-hidden="true" viewBox="0 0 12 8"><path d="m1 1 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2"/></svg>
  </label>;
}

export function VehicleBrowser({ catalog, offers=[], category, onLayer, selected, main, looks, disabled, position, onPosition, catalogFirst, onSwap, onChoose, onInspect }: {
  offers?: readonly BuildOffer[];
  looks?: Readonly<Record<string,HeroAppearance>>;
  catalog?: typeof allEntries;
  category: WorkshopCategory;
  onLayer: (type:WorkshopCategory,next:CatalogPosition,open?:boolean)=>void;
  selected?: string | null;
  main?: string | null;
  disabled: boolean;
  catalogFirst: boolean;
  onSwap: () => void;
  position: CatalogPosition;
  onPosition: (next: CatalogPosition) => void;
  onChoose: (item: VehicleEntry) => void;
  onInspect: (item: VehicleEntry) => void;
}) {
  const entries = catalog ?? allEntries;
  // Preserve search and pagination across inspection and customization.
  useSyncExternalStore(subscribeFleetFiles,fleetRevision,fleetRevision);
  const [expanded,setExpanded]=useState(false);
  const drawer=useRef<HTMLElement>(null);
  const toggle=useRef<HTMLButtonElement>(null);
  useLayoutEffect(()=>{
    if(!expanded)return;
    const dismiss=(e:PointerEvent)=>{
      if(e.target instanceof window.Node && !drawer.current?.contains(e.target))setExpanded(false);
    };
    const escape=(e:KeyboardEvent)=>{
      if(e.key!=="Escape" || (e.target===field.current && field.current?.value))return;
      e.stopPropagation();e.preventDefault();
      setExpanded(false);toggle.current?.focus();
    };
    window.addEventListener("pointerdown",dismiss,true);
    window.addEventListener("keydown",escape,true);
    return ()=>{
      window.removeEventListener("pointerdown",dismiss,true);
      window.removeEventListener("keydown",escape,true);
    };
  },[expanded]);
  const layers=position.layerOpen;
  const browse=useRef<HTMLButtonElement>(null);
  useLayoutEffect(()=>{
    if(!layers)return;
    const dismiss=(e:PointerEvent)=>{
      if(e.target instanceof window.Node && !drawer.current?.contains(e.target))onPosition({...position,layerOpen:false});
    };
    const escape=(e:KeyboardEvent)=>{
      if(e.key!=="Escape")return;
      e.stopPropagation();e.preventDefault();
      drawer.current?.querySelector<HTMLButtonElement>("[data-layer-back]")?.click();
    };
    window.addEventListener("pointerdown",dismiss,true);
    window.addEventListener("keydown",escape,true);
    return ()=>{
      window.removeEventListener("pointerdown",dismiss,true);
      window.removeEventListener("keydown",escape,true);
    };
  },[layers,position,onPosition]);
  const picker=useRef<HTMLInputElement>(null);
  const [fileState,setFileState]=useState("");
  const { query, anchor, group, access, mode, favoritesOnly = false } = position;
  const favorites = usePreferencesStore(s => s.favoriteVehicles);
  const modes: GroupMode[] = ["Class", category === "cars" ? "Make" : "Size", "Collection"];
  const { results, groups, accessModes } = workshopResults(entries, category, position, selected, favorites);
  const pageSize = useSyncExternalStore(subscribeWidth, stripCapacity, () => 6);
  const pages = Math.ceil(results.length / pageSize);
  // Removing the final favorite on a page should reveal the previous page.
  const page = Math.min(Math.floor(anchor / pageSize), Math.max(0, pages - 1));
  const start = page * pageSize;
  const visible = results.slice(start, start + pageSize);
  const available = visible.map(item => offers.filter(o=>fleetFamilyId(o.base)===fleetFamilyId(item.id)).length);
  const counts = visible.map((item,index) => workshopBuilds(item.id, entries).length + available[index]);
  const cardTitle = (item: VehicleEntry, index: number) =>
    counts[index] > 1 && !query && !access && !group && !position.vehicleClass
      ? fleetFamilyLabel(item.id) ?? item.name : item.name;
  const grid = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const focusSearch=useRef(false);
  useLayoutEffect(()=>{if(expanded&&focusSearch.current){field.current?.focus();focusSearch.current=false;}},[expanded]);
  const groupList = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    groupList.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [group, mode, expanded]);

  useLayoutEffect(() => {
    const element = grid.current;
    if (!element) return;
    element.scrollTop = 0;
    element.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [page, pageSize, query, group, access, mode, favoritesOnly]);

  const move = (query: string, page = 0) => {
    onPosition({ ...position, query, anchor: page * pageSize });
  };
  const clear = () => { move(""); field.current?.focus(); };
  const filterFavorites = () => {
    setExpanded(false);
    const next = { ...position, layerOpen:false, favoritesOnly:!favoritesOnly };
    const filtered = workshopResults(entries, category, next, selected, favorites).results;
    onPosition({ ...next, anchor:Math.max(0,filtered.findIndex(item => item.id === selected)) });
  };
  return <><aside ref={drawer} className="hero-roster vehicle-browser" aria-label="Vehicle catalog" data-expanded={expanded||!!layers}>
    <div data-controller-row className="catalog-trigger">
      <button type="button" ref={toggle} aria-expanded={expanded} aria-controls="vehicle-filters"
        aria-label="Search and filter vehicles" onClick={()=>{
          if(layers)onPosition({...position,layerOpen:false});
          setExpanded(open=>!open);
        }}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 7h5m4 0h9M3 17h9m4 0h5"/><circle cx="10" cy="7" r="2"/><circle cx="14" cy="17" r="2"/>
        </svg>
        </button>
      <GameButton variant="custom" className="vehicle-favorites-filter" aria-label="Show favorite vehicles"
        aria-pressed={favoritesOnly} title={favoritesOnly ? "Show all vehicles" : "Show favorite vehicles"}
        onPress={filterFavorites}>
        <svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"
          fill={favoritesOnly ? "currentColor" : "none"}>
          <path d="M12 2l3.1 6.3 7 1-5.1 5 1.2 7-6.2-3.4-6.2 3.4 1.2-7-5.1-5 7-1z"/>
        </svg>
      </GameButton>
      <button type="button" ref={browse} data-open-layers aria-expanded={!!layers} aria-label="Browse vehicles by type"
        onClick={()=>{
          setExpanded(false);
          onPosition({...position,layerOpen:!layers});
        }}>
        {layers?"Close":favoritesOnly?"Favorites":"Vehicles"} <span>{results.length}</span>
      </button>
    </div>
    {layers&&<VehicleLayers catalog={catalog} category={category} position={position} favorites={favorites}
      onStep={(type,next,open)=>{
        onLayer(type,next,open);
        if(!open)browse.current?.focus();
      }}
      close={()=>{onPosition({...position,layerOpen:false});browse.current?.focus();}}/>}
    {!layers&&(position.vehicleClass||position.ground)&&<button className="vehicle-layer-reset" type="button" aria-label="Clear vehicle class and refinement"
      onClick={()=>onPosition({...position,mode:"Class",ground:false,vehicleClass:undefined,group:"",anchor:0})}>
      {position.vehicleClass??"Ground"}{group&&" / "+group} ×
    </button>}
    <div id="vehicle-filters" hidden={!expanded}>
    <div className="vehicle-search" data-controller-row>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="10" cy="10" r="6.5"/><path d="M15 15l6 6"/>
      </svg>
      <input ref={field} type="search" value={query} aria-label="Search vehicles" placeholder="Search vehicles"
        autoComplete="off" spellCheck={false} enterKeyHint="search" maxLength={80}
        onChange={event => move(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") {
            event.preventDefault();
            if (query) clear();
            else field.current?.blur();
          } else if (event.key === "Enter" || event.key === "ArrowDown") {
            event.preventDefault();
            if (event.key === "Enter" && visible[0] && !disabled) {setExpanded(false);onChoose(visible[0]);}
            grid.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
          }
        }} />
      {!catalog&&allowFleetFiles&&category==="all"&&<>
        <input hidden style={{display:"none"}} ref={picker} type="file" accept=".glb" multiple onChange={async event=>{
          const files=Array.from(event.currentTarget.files??[]);
          event.currentTarget.value="";
          if(!files.length)return;
          setFileState("…");
          try{
            const count=await openFleetFiles(files);
            setFileState(count?String(count):"0");
            if(count)onPosition({...position,query:"normalized",ground:false,vehicleClass:undefined,anchor:0,access:"",group:""});
          }catch{setFileState("!");}
        }}/>
        <button type="button" className="vehicle-swap fleet-files" disabled={fileState==="…"} aria-label="Open private fleet GLBs for local preview"
          title="Preview matching private fleet GLBs on this device" onClick={()=>picker.current?.click()}>{fileState||"+ GLB"}</button>
      </>}
      {query && <button type="button" aria-label="Clear search" onClick={clear}>×</button>}
      <button type="button" className="vehicle-swap" aria-label="Swap vehicle and catalog" title="Swap vehicle and catalog"
        aria-pressed={catalogFirst} onClick={onSwap}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 8h17l-4-4M21 16H4l4 4"/>
        </svg>
      </button>
    </div>
    <div className="vehicle-modes" data-controller-row role="group" aria-label="Group vehicles by">
      {modes.map(value => <button key={value} type="button" aria-pressed={mode === value}
        onClick={() => onPosition({ ...position, mode: value, group: "", vehicleClass:undefined, anchor: 0 })}>{value}</button>)}
    </div>
    <div ref={groupList} className="vehicle-groups" role="group" aria-label="Vehicle groups">
      {groups.map(({ value, label, count, example }) =>
        <div key={value} data-controller-row>
          <button type="button" data-vehicle-group={value} aria-pressed={group === value}
            onFocus={event => event.currentTarget.scrollIntoView?.({ block: "nearest" })}
            onClick={() => onPosition({ ...position, group: value, anchor: 0 })}>
            <VehicleSilhouette example={example}/><span>{label}</span><span>{count}</span>
          </button>
        </div>)}
    </div>
    <div className="vehicle-pages">
      <CatalogFilter label="Vehicle access" value={access} options={accessModes}
        onChange={access => onPosition({ ...position, access, anchor: 0 })}/>
      <span role="status" aria-live="polite">{results.length ? <>{start + 1}–{start + visible.length} of {results.length}</> : "0 results"}</span>
    </div>
    </div>
  <div className="vehicle-strip" data-pages={pages>1}>
    {pages > 1 && <button type="button" className="strip-arrow" data-controller-row aria-label="Previous vehicles"
      onClick={() => move(query, (page + pages - 1) % pages)}>‹</button>}
    <div ref={grid} className="hero-roster-grid" data-controller-grid data-controller-row data-controller-columns={2}
      role="group" aria-label="Vehicle results">
      {visible.map((item, index) => <button key={item.id} type="button" className="hero-portrait-card vehicle-choice"
        style={{ flexBasis: 100 / pageSize + "%" }} data-hero={item.hero?.id} data-access={item.access} data-fleet-craft={item.access === "trial" ? item.id : undefined}
        data-fleet-reference={item.access === "preview" ? item.id : undefined} data-grid-item data-role={item.hero?.role}
        data-favorite={favorites.includes(favoriteVehicleId(item)) || undefined}
        aria-label={[cardTitle(item, index), buildLabel(item.id), item.type, ACCESS_LABELS[item.access], item.hero?.role.toUpperCase(), main === item.id && "Main vehicle",
          favorites.includes(favoriteVehicleId(item)) && "Favorite"].filter(Boolean).join(", ")}
        aria-pressed={item.id === selected} disabled={disabled}
        onFocus={event => event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" })}
        onClick={() => {
          setExpanded(false);
          onPosition({ ...position, layerOpen:false, anchor: start + index });
          if (item.id === selected) onInspect(item);
          else onChoose(item);
        }}>
        <span className="vehicle-choice-art">
          {item.craft ? <FleetPortrait craft={item.craft}/> : <HeroPortrait hero={item.id} appearance={item.hero && looks?.[item.hero.vehicle]} cacheOnly showStyleStatus={false}/>}
        </span>
        <span className="vehicle-choice-name">{cardTitle(item, index)}</span>
        <span className="vehicle-choice-caption" aria-hidden="true">
          <span>{category === "law" && lawClass(item) === "Patrol" && item.group !== "Patrol"
            ? "Patrol kit" : ae86Installed && item.id === "ae86" ? "Body kits" : available[index] ? "+" + available[index] + " included" : counts[index] > 1 ? counts[index] + " builds" : item.craft && item.name.toLowerCase().includes(item.type.toLowerCase())
            ? item.group + " · " + Math.round(item.craft.dimensions[2] * 3.28084) + " ft"
            : item.type}</span>
          <span className="vehicle-access" data-main={main === item.id}>
            {main === item.id ? "✓ Main" : item.access === "garage" ? "Garage" : item.access === "trial" ? "Trial" : "Preview"}
          </span>
        </span>
      </button>)}
      {!visible.length && favoritesOnly ? <div className="vehicle-empty">
        <strong>{favorites.length ? "No matching favorites" : "Choose Favorite on a vehicle to save it here."}</strong>
        <button type="button" onClick={filterFavorites}>Show all vehicles</button>
      </div> : !visible.length && <div className="vehicle-empty"><strong>No matching vehicles</strong>
        <button type="button" onClick={() => {
          onPosition({ mode, query: "", group: "", access: "", anchor: 0 });
          if(expanded)field.current?.focus();
          else {focusSearch.current=true;setExpanded(true);}
        }}>Clear filters</button>
      </div>}
    </div>
    {pages > 1 && <span className="vehicle-page-count" aria-live="polite">{page+1} / {pages}</span>}
    {pages > 1 && <button type="button" className="strip-arrow" data-controller-row aria-label="Next vehicles"
      onClick={() => move(query, (page + 1) % pages)}>›</button>}
  </div></aside></>;
}
