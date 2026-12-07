import {useEffect,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import {sanDiegoDistricts, districtPlanningRules} from "../src/worldBuilder/generation/sanDiegoDistricts";
import {hortonBlockPlan, hortonPlat} from "../src/worldBuilder/generation/cityPlanningBlocks";
import {bajaCorridors, bajaDistricts, bajaSources} from "../src/worldBuilder/roads/bajaCaliforniaCorridors";
import {regionalAirports, regionalFlightLegs} from "../src/worldBuilder/generation/regionalAirports";
import {region,ground} from "../src/worldBuilder/generation/binationalGeo";
import frame from "../src/worldBuilder/generation/binationalFrame.json";
import freeway from "../src/worldBuilder/roads/sanDiegoFreeways.json";
import satellite from "../src/assets/worlds/binational-satellite.webp";
import "./binational-atlas.css";

type Point=readonly number[];
type Layer="Roads"|"Districts"|"Airports";
type Feature={id:string;name:string;line:Point[];layer:Layer;description:string;source:string;credit:string;
  parent?:string;rules?:typeof districtPlanningRules[keyof typeof districtPlanningRules];airport?:typeof regionalAirports[number]};
const roads:Feature[]=bajaCorridors.flatMap(c=>c.sections.map(s=>({id:s.id,name:s.name,line:s.points,layer:"Roads",
  description:c.description,source:bajaSources[s.source].url,credit:bajaSources[s.source].name,
  parent:c.name+" · "+s.structure+" · "+s.lanes+" lanes ("+s.laneBasis+") · "+(s.alignment==="illustrative"?"authored alignment":"federal centerline")})));
const districts:Feature[]=[...sanDiegoDistricts.map(d=>({id:d.id,name:d.name,line:[[d.lon,d.lat]],layer:"Districts" as const,
  description:d.character,source:d.source,credit:"Community or landmark reference",parent:d.parent+" · "+d.approach,rules:districtPlanningRules[d.typology]})),
  ...bajaDistricts.map(d=>({id:d.id,name:d.name,line:[d.point],layer:"Districts" as const,description:d.character,
    source:bajaSources.metropolitan.url,credit:"Regional planning reference",parent:"Baja California · approximate location"}))];
const airports:Feature[]=regionalAirports.map(a=>({id:a.code,name:a.code+" · "+a.name,line:[[a.lon,a.lat]],layer:"Airports",
  description:a.landmark,source:a.architecture,credit:"Architectural reference",parent:"Runway "+a.runway,airport:a}));
const measuredBlocks=hortonBlockPlan();
const layers={Roads:roads,Districts:districts,Airports:airports}, all=[...roads,...districts,...airports];
const [west,south,east,north]=frame.bounds;
const nw=region.project(west,north),se=region.project(east,south);
const width=se.x-nw.x,height=se.z-nw.z;
function xy(p:Point){const v=region.project(p[0],p[1]);return [v.x-nw.x,v.z-nw.z];}
function path(line:readonly Point[]){return line.map((p,i)=>(i?"L":"M")+xy(p).map(Math.round).join(" ")).join(" ");}
const routePaths=roads.map(r=>path(r.line));
const anchors=Object.entries(freeway.routes).filter(([id])=>id==="5"||id==="905").flatMap(([,lines])=>lines.map(path));
function nativeView(p:Point,airport:boolean){
  const {x,z}=region.project(p[0],p[1]),y=ground(x,z),d=airport?230:120;
  const query=new URLSearchParams({map:"binational_practice",eye:[x-d,y+d*.67,z+d*.84].join(","),target:[x,y+4,z].join(","),time:"270"});
  return "./geographic-city.html?"+query;
}
function download(){
  const features=all.map(({id,name,layer,line,description,source,credit,parent,rules,airport})=>({
    type:"Feature",id,geometry:line.length===1?{type:"Point",coordinates:line[0]}:{type:"LineString",coordinates:line},
    properties:{name,layer,description,source,credit,context:parent,rules,airport},
  }));
  const collection={type:"FeatureCollection",name:"San Diego–Baja regional references",features,
    frame,historicParcelExample:{...hortonPlat,localMetres:hortonBlockPlan()},flightLegs:regionalFlightLegs,bajaCorridors,
    interpretation:"District points locate approximate public approaches. Authored game roads and flight legs are identified separately from surveyed alignments."};
  const url=URL.createObjectURL(new Blob([JSON.stringify(collection,null,2)],{type:"application/geo+json"}));
  const a=document.createElement("a");a.href=url;a.download="san-diego-baja-references.geojson";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function Atlas(){
  const initial=all.find(f=>f.id===new URLSearchParams(location.search).get("place")) ?? roads.find(f=>f.id==="soler-tunnel")!;
  const [focus,choose]=useState(initial),[zoom,setZoom]=useState(false),[dest,setDest]=useState("TIJ");
  function select(f:Feature){
    choose(f);if(f.id===dest)setDest(f.id==="TIJ"?"SAN":"TIJ");
    const u=new URL(location.href);u.searchParams.set("place",f.id);history.replaceState(null,"",u);
  }
  const point=focus.line[Math.floor(focus.line.length/2)], [cx,cy]=xy(point);
  const coords=focus.line.map(xy),xs=coords.map(p=>p[0]),ys=coords.map(p=>p[1]);
  const span=Math.max(focus.layer==="Districts"?650:1250,Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))*1.22;
  const view=zoom?[cx-span,cy-span,span*2,span*2]:[0,0,width,height];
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
    <label>Explore<select aria-label="Explore" value={focus.layer} onChange={e=>select(layers[e.target.value as Layer][0])}>{Object.keys(layers).map(k=><option key={k}>{k}</option>)}</select></label>
    <label>{focus.layer==="Roads"?"Road section":focus.layer==="Airports"?"Departure":"District or landmark"}<select aria-label={focus.layer==="Roads"?"Road section":focus.layer==="Airports"?"Departure":"District or landmark"} value={focus.id} onChange={e=>select(all.find(f=>f.id===e.target.value)!)}>{layers[focus.layer].map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
    {focus.airport && <label>Destination<select aria-label="Destination" value={dest} onChange={e=>setDest(e.target.value)}>{airports.filter(a=>a.id!==focus.id).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}</div>
    <h2>{focus.name}</h2><p className="reference">{focus.parent}</p><p>{focus.description}</p>
    {focus.rules && <details open><summary>{focus.rules.label}</summary><dl><dt>Street pattern</dt><dd>{focus.rules.street}</dd><dt>Frontage</dt><dd>{focus.rules.frontage}</dd><dt>Keep clear</dt><dd>{focus.rules.reserve}</dd></dl></details>}
    {focus.rules===districtPlanningRules["downtown-grid"] && <details><summary>Historic four-block study</summary>
      <svg viewBox={[-measuredBlocks.width/2,-measuredBlocks.depth/2,measuredBlocks.width,measuredBlocks.depth].join(" ")} width="100%" height="160" role="img" aria-label="Four rectangular blocks with six lots on either side of each block"><rect x={-measuredBlocks.width/2} y={-measuredBlocks.depth/2} width={measuredBlocks.width} height={measuredBlocks.depth} fill="#b6c0b5"/>
        {measuredBlocks.parcels.map(p=><rect key={p.id} x={p.x-p.width/2} y={p.z-p.depth/2} width={p.width} height={p.depth} fill={p.frontage==="west"?"#e6d2aa":"#e1bd8e"} stroke="#785f43" strokeWidth="1"/>)}</svg>
      <p className="reference">Typical 200 × 300 ft blocks, twelve 50 × 100 ft lots per block and an 80 ft street right-of-way. Broadway and Market are wider.</p></details>}
    {leg && <p><strong>{leg.from} → {leg.to}</strong> · {leg.distanceKm.toFixed(1)} km geographically. In Free Drive, pause and open Fleet. Choose an aircraft and these runways, then start the practice flight.</p>}
    <a className="native" href={nativeView(point,!!focus.airport)}>View in the 3D world</a>
    <details className="sources"><summary>Sources and export</summary><a href={focus.source}>{focus.credit}</a>{focus.layer==="Roads" && bajaCorridors[0].sections.some(s=>s.id===focus.id) && <a href={bajaSources.visual.url}>Viaduct drive · Wilcer</a>}{focus.rules && <a href={focus.rules.source}>Planning reference</a>}{focus.airport && <a href={focus.airport.source}>Airfield reference</a>}<p>Contains modified Copernicus Sentinel data (2024). Terrain uses Copernicus GLO-90 elevation and ESA WorldCover 2021.</p><button onClick={download} className="secondary">Download regional GeoJSON</button></details>
  </aside><section className="map" ref={mapElement} aria-label="Regional satellite map">
    <svg viewBox={view.join(" ")} aria-label={"North-up regional map centered on "+(zoom?focus.name:"San Diego and Baja California")}><image href={satellite} x="0" y="0" width={width} height={height} preserveAspectRatio="none"/><rect width={width} height={height} fill="#122934" opacity=".23"/>
      {anchors.map((d,i)=><path key={i} d={d} stroke="#d8ddd1" fill="none" vectorEffect="non-scaling-stroke" strokeWidth="1.5"/>)}
      {roads.map((r,i)=><path key={r.id} d={routePaths[i]} fill="none" stroke={r===focus?"#ffb851":"#d8ddd1"} vectorEffect="non-scaling-stroke" strokeWidth={r===focus?5:1.45} onClick={()=>select(r)}/>)}
      {focus.layer==="Districts" && districts.map(d=>{const [x,y]=xy(d.line[0]);return <circle key={d.id} cx={x} cy={y} r={3.3/scale} fill="#ffd6a1" onClick={()=>select(d)}/>;})}
      {focus.layer==="Airports" && <path d={path([point,target.line[0]])} stroke="#74f2db" strokeDasharray="7 4" vectorEffect="non-scaling-stroke"/>}
      {airports.map(a=>{const [x,y]=xy(a.line[0]);return <g key={a.id} onClick={()=>select(a)}><circle cx={x} cy={y} r={4/scale} fill="#75f4da" stroke="#143b3b" vectorEffect="non-scaling-stroke"/>{focus.layer==="Airports" && label(a.line[0],a.id,a.id==="SDM"?-6:6)}</g>;})}
      <circle cx={cx} cy={cy} r={6/scale} fill="#ffb851" stroke="white" vectorEffect="non-scaling-stroke" strokeWidth="2"/>
      {zoom?label(point,focus.id==="TIJ"?"TIJ":focus.name,-10):[["San Diego",-117.16,32.72],["Tijuana",-117.025,32.525],["Tecate",-116.625,32.565],["Rosarito",-117.058,32.34],["Ensenada",-116.625,31.858]].map(([s,x,y])=>label([Number(x),Number(y)],String(s),8))}
    </svg><div className="map-controls"><button type="button" onClick={()=>setZoom(!zoom)}>{zoom?"Full region":"Zoom to selection"}</button></div>
    <div className="legend"><span><i style={{background:"#ffb851"}}/>Selection</span><span><i style={{background:"#d8ddd1"}}/>Roads</span><span><i style={{background:"#75f4da"}}/>Airfields</span><span>↑ North</span></div>
  </section></div>;
}
createRoot(document.querySelector("#root")!).render(<Atlas/>);
