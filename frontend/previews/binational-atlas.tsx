import {useEffect,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import {sanDiegoDistricts, districtPlanningRules} from "../src/worldBuilder/generation/sanDiegoDistricts";
import {sanDiegoWaterfront, waterfrontPlanningRules, type WaterfrontSite} from "../src/worldBuilder/generation/sanDiegoWaterfront";
import {sanDiegoGolf, type GolfSite} from "../src/worldBuilder/generation/sanDiegoGolf";
import {regionalWaterfrontViews} from "../src/worldBuilder/generation/regionalMarinaDistrict";
import {hortonBlockPlan, hortonPlat} from "../src/worldBuilder/generation/cityPlanningBlocks";
import {bajaCorridors, bajaDistricts, bajaSources} from "../src/worldBuilder/roads/bajaCaliforniaCorridors";
import {regionalAirports, regionalFlightLegs} from "../src/worldBuilder/generation/regionalAirports";
import {region,ground} from "../src/worldBuilder/generation/binationalGeo";
import frame from "../src/worldBuilder/generation/binationalFrame.json";
import freeway from "../src/worldBuilder/roads/sanDiegoFreeways.json";
import satellite from "../src/assets/worlds/binational-satellite.webp";
import "./binational-atlas.css";

type Point=readonly number[];
type Layer="Roads"|"Districts"|"Airports"|"Waterfront"|"Yacht clubs"|"Golf courses";
type Extent="region"|"layer"|"place";
const placeLabel:Record<Layer,string>={Roads:"Road section",Districts:"District or landmark",Airports:"Departure",Waterfront:"Waterfront site","Yacht clubs":"Yacht club","Golf courses":"Golf course"};
const layerSlugs:Record<Layer,string>={Roads:"roads",Districts:"districts",Airports:"airports",Waterfront:"waterfront","Yacht clubs":"yacht-clubs","Golf courses":"golf-courses"};
const venueLayer=(layer:Layer)=>layer==="Yacht clubs" || layer==="Golf courses";
type Feature={id:string;name:string;line:Point[];layer:Layer;description:string;source:string;credit:string;
  parent?:string;waterfront?:WaterfrontSite;golf?:GolfSite;rules?:typeof districtPlanningRules[keyof typeof districtPlanningRules];airport?:typeof regionalAirports[number]};
const roads:Feature[]=bajaCorridors.flatMap(c=>c.sections.map(s=>({id:s.id,name:s.name,line:s.points,layer:"Roads",
  description:c.description,source:bajaSources[s.source].url,credit:bajaSources[s.source].name,
  parent:c.name+" · "+s.structure+" · "+s.lanes+" lanes ("+s.laneBasis+") · "+(s.alignment==="illustrative"?"authored alignment":"federal centerline")})));
const districts:Feature[]=[...sanDiegoDistricts.map(d=>({id:d.id,name:d.name,line:[[d.lon,d.lat]],layer:"Districts" as const,
  description:d.character,source:d.source,credit:"Community or landmark reference",parent:d.parent+" · "+d.approach,rules:districtPlanningRules[d.typology]})),
  ...bajaDistricts.map(d=>({id:d.id,name:d.name,line:[d.point],layer:"Districts" as const,description:d.character,
    source:bajaSources.metropolitan.url,credit:"Regional planning reference",parent:"Baja California · approximate location"}))];
const airports:Feature[]=regionalAirports.map(a=>({id:a.code,name:a.code+" · "+a.name,line:[[a.lon,a.lat]],layer:"Airports",
  description:a.landmark,source:a.architecture,credit:"Architectural reference",parent:"Runway "+a.runway,airport:a}));
const waterfront:Feature[]=sanDiegoWaterfront.map(site=>({
  id:site.id,name:site.name,line:[[site.lon,site.lat]],layer:site.kind==="yacht club"?"Yacht clubs":"Waterfront",description:site.character,
  parent:site.area+" · "+site.kind,credit:site.sourceName,source:site.source,waterfront:site,
}));
const courses:Feature[]=sanDiegoGolf.map(golf=>({
  id:golf.id,name:golf.name,line:[[golf.lon,golf.lat]],layer:"Golf courses",description:golf.character,
  parent:golf.area,credit:golf.sourceName,source:golf.source,golf,
}));
const measuredBlocks=hortonBlockPlan();
const layers:Record<Layer,Feature[]>={Roads:roads,Districts:districts,Airports:airports,
  Waterfront:waterfront.filter(f=>f.layer==="Waterfront"),"Yacht clubs":waterfront.filter(f=>f.layer==="Yacht clubs"),"Golf courses":courses};
const all=Object.values(layers).flat();
const [west,south,east,north]=frame.bounds;
const nw=region.project(west,north),se=region.project(east,south);
const width=se.x-nw.x,height=se.z-nw.z;
function xy(p:Point){const v=region.project(p[0],p[1]);return [v.x-nw.x,v.z-nw.z];}
function venuesView(sites:Feature[]) {
  const points=sites.map(site=>xy(site.line[0]));
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  const pad=Math.max(100,(Math.max(right-left,bottom-top))*.12);
  return [left-pad,top-pad,right-left+2*pad,bottom-top+2*pad];
}
function path(line:readonly Point[]){return line.map((p,i)=>(i?"L":"M")+xy(p).map(Math.round).join(" ")).join(" ");}
const routePaths=roads.map(r=>path(r.line));
const anchors=Object.entries(freeway.routes).filter(([id])=>id==="5"||id==="905").flatMap(([,lines])=>lines.map(path));
function nativeView(p:Point,feature:Feature){
  const {x,z}=region.project(p[0],p[1]),y=ground(x,z),d=feature.airport?230:120;
  const study=feature.waterfront && regionalWaterfrontViews[feature.id];
  const eye=study?.eye ?? [x-d,y+d*.67,z+d*.84];
  const target=study?.target ?? [x,y+4,z];
  const query=new URLSearchParams({map:"binational_practice",eye:eye.join(","),target:target.join(","),time:feature.id==="sd-yacht-club"?"240":"270"});
  return "./geographic-city.html?"+query;
}
function download(){
  const features=all.map(({id,name,layer,line,description,source,credit,parent,rules,airport,waterfront:site,golf})=>({
    type:"Feature",id,geometry:line.length===1?{type:"Point",coordinates:line[0]}:{type:"LineString",coordinates:line},
    // Existing GIS consumers group every waterfront site under the Waterfront layer.
    properties:{name,layer:site?"Waterfront":layer,description,source,credit,context:parent,rules,airport,waterfront:site,golf,
      venueType:venueLayer(layer)?placeLabel[layer]:undefined,
      representation:site||golf ? (regionalWaterfrontViews[id]?"modeled":"reference") : undefined,
      modeledWaterfront:site ? Boolean(regionalWaterfrontViews[id]) : undefined,waterfrontRule:site ? waterfrontPlanningRules[site.typology] : undefined},
  }));
  const collection={type:"FeatureCollection",name:"San Diego–Baja regional references",features,
    frame,historicParcelExample:{...hortonPlat,localMetres:hortonBlockPlan()},flightLegs:regionalFlightLegs,bajaCorridors,
    interpretation:"Districts, waterfront sites and golf facilities have geographic reference points. Golf records identify their published facilities and the location represented by the point. Waterfront records describe access and berth layout. Venue representation identifies modeled sites in the regional game. Authored game roads and flight legs are identified separately from surveyed alignments."};
  const url=URL.createObjectURL(new Blob([JSON.stringify(collection,null,2)],{type:"application/geo+json"}));
  const a=document.createElement("a");a.href=url;a.download="san-diego-baja-references.geojson";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function Atlas(){
  const params=new URLSearchParams(location.search);
  const linkedPlace=all.find(f=>f.id===params.get("place"));
  const linkedLayer=(Object.keys(layers) as Layer[]).find(layer=>layerSlugs[layer]===params.get("layer"));
  const initial=linkedPlace ?? (linkedLayer&&layers[linkedLayer][0]) ?? roads.find(f=>f.id==="soler-tunnel")!;
  const [focus,choose]=useState(initial),[extent,setExtent]=useState<Extent>(venueLayer(initial.layer)?(linkedPlace?"place":"layer"):"region"),[dest,setDest]=useState("TIJ");
  function select(f:Feature,category=false){
    choose(f);if(f.id===dest)setDest(f.id==="TIJ"?"SAN":"TIJ");
    if(venueLayer(f.layer))setExtent(category?"layer":"place");
    else if(extent==="layer"||venueLayer(focus.layer))setExtent("region");
    const u=new URL(location.href);
    u.searchParams.set("layer",layerSlugs[f.layer]);
    if(category)u.searchParams.delete("place");else u.searchParams.set("place",f.id);
    history.replaceState(null,"",u);
  }
  const point=focus.line[Math.floor(focus.line.length/2)], [cx,cy]=xy(point);
  const coords=focus.line.map(xy),xs=coords.map(p=>p[0]),ys=coords.map(p=>p[1]);
  const localSpan=focus.waterfront?270:focus.golf?170:focus.layer==="Districts"?650:1250;
  const waterfrontRule=focus.waterfront && waterfrontPlanningRules[focus.waterfront.typology];
  const span=Math.max(localSpan,Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))*1.22;
  const view=extent==="place"?[cx-span,cy-span,span*2,span*2]:extent==="layer"?venuesView(layers[focus.layer]):[0,0,width,height];
  const target=airports.find(a=>a.id===dest)!;
  const leg=regionalFlightLegs.find(l=>l.from===focus.id && l.to===dest);
  // Fixed labels in screen space preserve legibility when zooming and resizing.
  const [dimensions,resize]=useState({w:700,h:850});
  const mapElement=useRef<HTMLElement>(null);
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>{const r=entry.contentRect;resize({w:r.width,h:r.height});});
    if(mapElement.current)observer.observe(mapElement.current);
    return ()=>observer.disconnect();
  },[]);
  const scale=Math.min(dimensions.w/view[2],dimensions.h/view[3]);
  const label=(p:Point,title:string,dy=0)=>{const [x,y]=xy(p);return <text key={title} x={x+8/scale} y={y+dy/scale} style={{fontSize:12/scale,strokeWidth:3/scale}}>{title}</text>;};
  return <div className="atlas"><aside><h1>San Diego<br/>to Baja</h1><div className="selectors">
    <label>Explore<select aria-label="Explore" value={focus.layer} onChange={e=>select(layers[e.target.value as Layer][0],true)}>{Object.keys(layers).map(k=><option key={k}>{k}</option>)}</select></label>
    <label>{placeLabel[focus.layer]}<select aria-label={placeLabel[focus.layer]} value={focus.id} onChange={e=>select(all.find(f=>f.id===e.target.value)!)}>{layers[focus.layer].map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
    {focus.airport && <label>Destination<select aria-label="Destination" value={dest} onChange={e=>setDest(e.target.value)}>{airports.filter(a=>a.id!==focus.id).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}</div>
    <h2>{focus.name}</h2><p className="reference">{focus.parent}</p>
    {venueLayer(focus.layer) && <p className="venue-status">{regionalWaterfrontViews[focus.id]?"Modeled in the regional world":"Reference pin"}</p>}
    <p>{focus.description}</p>
    {focus.golf && <dl><dt>Mapped location</dt><dd>{focus.golf.approach} · {focus.golf.address}</dd>
      <dt>Golf facilities</dt><dd>{focus.golf.holes} holes</dd><dt>Real-world access</dt><dd>{focus.golf.access}</dd></dl>}
    {focus.waterfront && waterfrontRule && <details open><summary>{waterfrontRule.label}</summary><dl>
      <dt>Shore connection</dt><dd>{waterfrontRule.shore}</dd><dt>Dock pattern</dt><dd>{waterfrontRule.water}</dd>
      <dt>Keep clear</dt><dd>{waterfrontRule.reserve}</dd>
      {focus.waterfront.dimensions && <><dt>Approximate pier dimensions</dt><dd>{focus.waterfront.dimensions.pierLengthM} × {focus.waterfront.dimensions.pierWidthM} m</dd></>}
      <dt>Real-world access</dt><dd>{focus.waterfront.access}</dd>
    </dl><p className="reference">{focus.waterfront.address} · {focus.waterfront.approach}</p></details>}
    {focus.rules && <details open><summary>{focus.rules.label}</summary><dl><dt>Street pattern</dt><dd>{focus.rules.street}</dd><dt>Frontage</dt><dd>{focus.rules.frontage}</dd><dt>Keep clear</dt><dd>{focus.rules.reserve}</dd></dl></details>}
    {focus.rules===districtPlanningRules["downtown-grid"] && <details><summary>Historic four-block study</summary>
      <svg viewBox={[-measuredBlocks.width/2,-measuredBlocks.depth/2,measuredBlocks.width,measuredBlocks.depth].join(" ")} width="100%" height="160" role="img" aria-label="Four rectangular blocks with six lots on either side of each block"><rect x={-measuredBlocks.width/2} y={-measuredBlocks.depth/2} width={measuredBlocks.width} height={measuredBlocks.depth} fill="#b6c0b5"/>
        {measuredBlocks.parcels.map(p=><rect key={p.id} x={p.x-p.width/2} y={p.z-p.depth/2} width={p.width} height={p.depth} fill={p.frontage==="west"?"#e6d2aa":"#e1bd8e"} stroke="#785f43" strokeWidth="1"/>)}</svg>
      <p className="reference">Typical 200 × 300 ft blocks, twelve 50 × 100 ft lots per block and an 80 ft street right-of-way. Broadway and Market are wider.</p></details>}
    {focus.id==="sd-yacht-club" && <p>In the regional game, open <strong>Pause → Fleet → Harbor RIB</strong> to cast off from the yacht basin.</p>}
    {leg && <p><strong>{leg.from} → {leg.to}</strong> · {leg.distanceKm.toFixed(1)} km geographically. In Free Drive, pause and open Fleet. Choose an aircraft and these runways, then start the practice flight.</p>}
    <a className="native" href={nativeView(point,focus)}>{focus.waterfront?(regionalWaterfrontViews[focus.id]?"Visit the modeled waterfront":"View this shoreline in 3D"):focus.golf?"View the course location in 3D":"View in the 3D world"}</a>
    <details className="sources"><summary>Sources and export</summary><a href={focus.source}>{focus.credit}</a>
      {(focus.golf?.locationSource||focus.waterfront?.locationSource) && <a href={focus.golf?.locationSource??focus.waterfront?.locationSource}>Location reference</a>}
      {focus.layer==="Roads" && bajaCorridors[0].sections.some(s=>s.id===focus.id) && <a href={bajaSources.visual.url}>Viaduct drive · Wilcer</a>}{focus.rules && <a href={focus.rules.source}>Planning reference</a>}{focus.airport && <a href={focus.airport.source}>Airfield reference</a>}{waterfrontRule && <a href={waterfrontRule.source}>Waterfront planning reference</a>}<p>Contains modified Copernicus Sentinel data (2024). Terrain uses Copernicus GLO-90 elevation and ESA WorldCover 2021.</p><button onClick={download} className="secondary">Download regional GeoJSON</button></details>
  </aside><section className="map" ref={mapElement} aria-label="Regional satellite map">
    <svg viewBox={view.join(" ")} aria-label={"North-up map · "+(extent==="place"?focus.name:extent==="layer"?focus.layer:"San Diego and Baja California")}><image href={satellite} x="0" y="0" width={width} height={height} preserveAspectRatio="none"/><rect width={width} height={height} fill="#122934" opacity=".23"/>
      {anchors.map((d,i)=><path key={i} d={d} stroke="#d8ddd1" fill="none" vectorEffect="non-scaling-stroke" strokeWidth="1.5"/>)}
      {roads.map((r,i)=><path key={r.id} d={routePaths[i]} fill="none" stroke={r===focus?"#ffb851":"#d8ddd1"} vectorEffect="non-scaling-stroke" strokeWidth={r===focus?5:1.45} onClick={()=>select(r)}/>)}
      {focus.layer==="Districts" && districts.map(d=>{const [x,y]=xy(d.line[0]);return <circle key={d.id} cx={x} cy={y} r={3.3/scale} fill="#ffd6a1" onClick={()=>select(d)}/>;})}
      {(focus.waterfront||focus.golf) && layers[focus.layer].map(site=>{const [x,y]=xy(site.line[0]);return <g key={site.id} onClick={()=>select(site)}>
        <title>{site.name}</title><circle cx={x} cy={y} r={10/scale} fill="transparent"/>
        <circle cx={x} cy={y} r={4.5/scale} fill={focus.golf?"#bde688":"#88cef4"} stroke="#103c50" vectorEffect="non-scaling-stroke"/></g>;})}
      {focus.layer==="Airports" && <path d={path([point,target.line[0]])} stroke="#74f2db" strokeDasharray="7 4" vectorEffect="non-scaling-stroke"/>}
      {airports.map(a=>{const [x,y]=xy(a.line[0]);return <g key={a.id} onClick={()=>select(a)}><circle cx={x} cy={y} r={4/scale} fill="#75f4da" stroke="#143b3b" vectorEffect="non-scaling-stroke"/>{focus.layer==="Airports" && label(a.line[0],a.id,a.id==="SDM"?-6:6)}</g>;})}
      <circle cx={cx} cy={cy} r={6/scale} fill="#ffb851" stroke="white" vectorEffect="non-scaling-stroke" strokeWidth="2" pointerEvents="none"/>
      {extent==="place"?label(point,focus.name,-10):[["San Diego",-117.16,32.72],["Tijuana",-117.025,32.525],["Tecate",-116.625,32.565],["Rosarito",-117.058,32.34],["Ensenada",-116.625,31.858]].map(([s,x,y])=>label([Number(x),Number(y)],String(s),8))}
    </svg><div className="map-controls">{venueLayer(focus.layer)?<select aria-label="Map extent" value={extent} onChange={e=>setExtent(e.target.value as Extent)}>
      <option value="layer">All {focus.layer.toLowerCase()}</option><option value="place">Selected place</option><option value="region">Full region</option>
    </select>:<button type="button" onClick={()=>setExtent(extent==="place"?"region":"place")}>{extent==="place"?"Full region":"Zoom to selection"}</button>}</div>
    <div className="legend"><span><i style={{background:"#ffb851"}}/>Selection</span><span><i style={{background:"#d8ddd1"}}/>Roads</span><span><i style={{background:"#75f4da"}}/>Airfields</span>{(focus.waterfront||focus.golf) && <span><i style={{background:focus.golf?"#bde688":"#88cef4"}}/>{focus.layer==="Waterfront"?"Waterfront sites":focus.layer}</span>}<span>↑ North</span></div>
  </section></div>;
}
const container=document.querySelector<HTMLElement>("[data-regional-atlas]");
if(container)createRoot(container).render(<Atlas/>);
