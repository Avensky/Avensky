import { useMemo, useRef, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { depotStreets, geoDefault, geographicDistrict, travelPlan, type GeoRecipe } from "../generation/geoDistrict";
import { readStreets } from "../generation/geoStreets";
import "./excavationTools.css";

type Result=ReturnType<typeof geographicDistrict>;
const sample=readStreets(depotStreets,geoDefault.scale);
const point=(coords:number[])=>coords.join(",");

export function DistrictPicture({district}:{district?:Result}){
  const {nodes,edges,blocks}=district?.graph??sample;
  const width=2*Math.max(...nodes.map(p=>Math.abs(p[0])))+50;
  const depth=2*Math.max(...nodes.map(p=>Math.abs(p[1])))+38;
  const buildings=district?.layout.objects.filter(o=>o.id.endsWith("-landmark") || o.id.includes("-lot-"));
  const bay=!district || district.layout.objects.some(o=>o.id==="geo-water");
  return <svg viewBox={[-width/2,-depth/2,width,depth].join(" ")} width="100%" height="100%" role="img"
    aria-label="District plan with streets and building footprints">
    <rect x={-width/2} y={-depth/2} width={width} height={depth} fill="#162e37"/>
    {bay && <path d={`M${-width/2} ${-depth/2}l30 0 -18 ${depth}h-12Z`} fill="#197697"/>}
    {blocks.map((ring,i)=><polygon key={i} points={ring.map(j=>point(nodes[j])).join(" ")} fill={i%2?"#365651":"#35504a"}/>)}
    {buildings?.map(o=><rect key={o.id} transform={`translate(${o.position[0]} ${o.position[2]}) rotate(${-o.yaw})`}
      x={-o.size[0]/2} y={-o.size[2]/2} width={o.size[0]} height={o.size[2]}
      fill={o.id.endsWith("-landmark")?"#ffbc62":"#6bb5a8"}/>)}
    {edges.map(({a,b,name},i)=><line key={i} x1={nodes[a][0]} y1={nodes[a][1]} x2={nodes[b][0]} y2={nodes[b][1]}
      stroke="#d7e8de" strokeWidth="6" strokeLinecap="round"><title>{name}</title></line>)}
    {nodes.map(([x,z],i)=><circle key={i} cx={x} cy={z} r="4.3" fill="#f5b855"/>)}
    {district?.layout.spawns?.map(s=><circle key={s.id} cx={s.position[0]} cy={s.position[2]} r="4.9"
      fill={s.team==="red"?"#fa836c":"#6dc0ff"} stroke="#132839" strokeWidth="1.4"/>)}
  </svg>;
}

export function GeographicGenerator({create}:{create:(result:Result)=>void}){
  const [recipe,set]=useState<GeoRecipe>(geoDefault);
  const [custom,choose]=useState(false),[text,edit]=useState(""),[error,fail]=useState("");
  const [pace,speed]=useState<20|30|45>(30);
  const file=useRef<HTMLInputElement>(null),request=useRef(0);
  const result=useMemo(()=>{
    try{return geographicDistrict(recipe);}
    catch(e){return e instanceof Error?e.message:"Check your street data.";}
  },[recipe]);
  const current=custom?!!text.trim() && recipe.source===text:recipe.source===undefined;
  const district=current && typeof result!=="string"?result:null;
  const plan=district && travelPlan(district,pace);
  const change=(patch:Partial<GeoRecipe>)=>set(r=>({...r,...patch}));
  const switchSource=(local:boolean)=>{
    request.current++;choose(local);fail("");change({source:local?text:undefined});
  };
  const load=async(data:File)=>{
    const revision=++request.current;
    if(data.size>256*1024){fail("Choose a GeoJSON file up to 256 KiB.");return;}
    edit("");fail("");change({source:""});
    try{
      const raw=await data.text();
      if(revision===request.current){edit(raw);change({source:raw});fail("");}
    }catch{if(revision===request.current)fail("Could not read this file.");}
  };
  return <div className="ww-route">
    <div className="ww-route-actions">
      <WorldButton selected={!custom} onPress={()=>switchSource(false)}>San Diego</WorldButton>
      <WorldButton selected={custom} onPress={()=>switchSource(true)}>Import GeoJSON</WorldButton>
    </div>
    {custom?<div className="ww-route-field">
      <input type="file" hidden ref={file} accept=".geojson,.json,application/geo+json,application/json" onChange={e=>{
        const data=e.target.files?.[0];e.target.value="";if(data)void load(data);
      }}/>
      <WorldButton onPress={()=>file.current?.click()}>Choose street file</WorldButton>
      <textarea aria-label="Street GeoJSON" value={text} rows={3} maxLength={262144}
        placeholder="Paste a GeoJSON FeatureCollection" onChange={e=>{request.current++;edit(e.target.value);fail("");}}/>
      <WorldButton disabled={!text.trim()} onPress={()=>{fail("");change({source:text});}}>Preview streets</WorldButton>
      <p className="ww-route-note">Use connected 2D surface streets in WGS84, up to 256 KiB. All roads become two-way. Heights are generated.</p>
    </div>:<p className="ww-route-note">Depot Quarter · An original take on Kettner and Broadway. Gold sites mark the depot, tower, gallery and plaza.</p>}
    {district && !error && <>
      <div style={{height:"clamp(138px,27vh,238px)"}}><DistrictPicture district={district}/></div>
      <div role="status" className="ww-route-summary"><strong>{district.graph.blocks.length} blocks · {district.lots} sites</strong>
        <span>{(district.distance/1000).toFixed(2)} km of streets · {district.rise.toFixed(1)} m relief</span></div>
      <WorldButton className="ww-primary" onPress={()=>create(district)}>Create separate project</WorldButton>
    </>}
    {(error || (current && typeof result==="string")) &&
      <p className="ww-route-error" role="alert">{error||String(result)}</p>}
    <div className="ww-route-field">Street spacing<div className="ww-route-presets">
      {[.65,.8,.95].map(scale=><WorldButton key={scale} selected={recipe.scale===scale}
        onPress={()=>change({scale})}>{Math.round(100*scale)}%</WorldButton>)}
    </div></div>
    <div className="ww-route-field">Terrain<div className="ww-route-presets">
      {(["Flat","Hills","Valley"] as const).map(relief=><WorldButton key={relief} selected={recipe.relief===relief}
        onPress={()=>change({relief})}>{relief}</WorldButton>)}
    </div></div>
    <div className="ww-route-field">Buildings<div className="ww-route-actions">
      <WorldButton selected={!recipe.fill} onPress={()=>change({fill:false})}>Streets only</WorldButton>
      <WorldButton selected={recipe.fill} onPress={()=>change({fill:true})}>Fill blocks</WorldButton>
      {recipe.fill && <><WorldButton onPress={()=>change({seed:(recipe.seed-1)>>>0})}>Previous mix</WorldButton>
        <WorldButton onPress={()=>change({seed:(recipe.seed+1)>>>0})}>Next mix</WorldButton></>}
    </div></div>
    {district && plan && !error && <>
      <p className="ww-route-note">Mix {recipe.seed} · {district.budget.pieces} / 2,048 pieces · {Math.ceil(district.budget.bytes/1024)} / 1,024 KiB</p>
      <div className="ww-route-field">Average km/h including stops<div className="ww-route-presets">
        {([20,30,45] as const).map(v=><WorldButton key={v} selected={pace===v} onPress={()=>speed(v)}>{v} km/h</WorldButton>)}
      </div></div>
      <p className="ww-route-note">Estimated crossing · {Math.round(plan.metres)} m in {Math.round(plan.seconds)} s.
        A 40-minute city route at this pace would span {Number(plan.cityKm.toFixed(1))} km. Planning estimate only.</p>
    </>}
  </div>;
}
