import { useMemo, useState } from "react";
import { buildCoronadoStreetNetwork, streetGrid } from "../../worldBuilder/roads/coronadoStreetNetwork.ts";
import CaysBayRepairReview from "./CaysBayRepairReview.tsx";
import CaysPassageMap from "./CaysPassageMap.tsx";
import installedCays from "../../worldBuilder/roads/caysNativeSurfaceAudit.json" with {type:"json"};
import "./coronadoStreets.css";

const network = buildCoronadoStreetNetwork();
const nodes = new Map(network.nodes.map(node => [node.id, node]));
const roads = new Map(network.roads.map(road => [road.tlid, road]));
type Node = typeof network.nodes[number];
type Road = typeof network.roads[number];

const nodeRoads = (node: Node) => node.roads.map(id => roads.get(id)!).filter(Boolean);
const title = (node: Node) => [...new Set(nodeRoads(node).map(r => r.name || "Unnamed road"))].join(" × ");
const first = network.nodes.find(n => /orange/i.test(title(n)) && /4th|fourth/i.test(title(n))) ?? network.nodes[0];
const byStreet = new Map<string, Set<number>>();
for (const road of network.roads) {
  if (!road.name) continue;
  const list = byStreet.get(road.name) ?? new Set<number>();
  list.add(road.from); list.add(road.to);
  byStreet.set(road.name,list);
}
const streetNames = [...byStreet.keys()].sort((a,b) => a.localeCompare(b,undefined,{numeric:true}));
const svgPath = (points: number[][]) => points.map(([x,z],i) => (i ? "L" : "M") + x.toFixed(1) + " " + z.toFixed(1)).join("");
const lines = new Map(network.roads.map(r => [r.tlid, svgPath(r.samples.map(p => [p.x,p.z]))]));
const regionPath = (region:string) => network.roads.filter(r => r.region === region).map(r => lines.get(r.tlid)).join("");
const villagePath = regionPath("village"), strandPath = regionPath("strand");
function bounds(points:number[][], padding:number) {
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const [x,z] of points) {left=Math.min(left,x);top=Math.min(top,z);right=Math.max(right,x);bottom=Math.max(bottom,z);}
  return [left-padding,top-padding,Math.max(2*padding,right-left+2*padding),Math.max(2*padding,bottom-top+2*padding)].join(" ");
}
const allBounds = bounds(network.nodes.map(n => n.point),120);
const laneNames:Record<string,string> = {L:"Left",T:"Through",R:"Right"};
const metres = (n:number) => (n < 1000 ? Math.round(n) + " m" : (n/1000).toFixed(2) + " km");
const compass = (dx:number,dz:number) => ["N","NE","E","SE","S","SW","W","NW"][(Math.round(Math.atan2(dx,-dz)/(Math.PI/4))+8)%8];

// A neighbour button follows the actual edge chain across digitizing vertices.
// It stops where another branch joins, the street changes, or the road ends.
function inspectAlong(start:Node, firstRoad:Road) {
  let road=firstRoad, node=start;
  const seen=new Set<number>();
  while (!seen.has(road.tlid)) {
    seen.add(road.tlid);
    node=nodes.get(road.from === node.id ? road.to : road.from)!;
    const next=nodeRoads(node).filter(r => r.tlid !== road.tlid);
    if(next.length !== 1 || next[0].name !== road.name || seen.has(next[0].tlid)) break;
    road=next[0];
  }
  return node;
}

function GradeProfile({road}: {road:Road}) {
  const runs=road.gradeSpans.map(([start,end])=>road.samples.filter(s=>s.s>=start && s.s<=end && s.navd88!==null));
  const heights=runs.flatMap(run=>run.map(s=>s.navd88!));
  if(!heights.length)return <p className="cs-evidence">Surface grade held along this arm.</p>;
  const low=Math.floor(Math.min(...heights)),high=Math.max(low+1,Math.ceil(Math.max(...heights)));
  const line=(run:Road["samples"])=>svgPath(run.map(s=>[38+224*s.s/road.lengthM,60-48*(s.navd88!-low)/(high-low)]));
  return <svg viewBox="0 0 290 82" className="cs-profile" role="img" aria-label={`Ground profile from ${low} to ${high} metres NAVD88 along ${road.name}`}>
    <path d="M38 12V60H262" stroke="#749487" fill="none"/>
    <path d="M38 12H262" stroke="#dce6dc" strokeDasharray="2 3"/>
    {runs.map((run,i)=><path key={i} d={line(run)} fill="none" stroke={road.gradeSources[i]?.source==="county"?"#a25229":"#08694e"} strokeWidth="2.4"/>)}
    <g fill="#39554a" fontSize="9"><text x="32" y="15" textAnchor="end">{high} m</text>
      <text x="32" y="63" textAnchor="end">{low} m</text><text x="38" y="75">0 m</text>
      <text x="262" y="75" textAnchor="end">{metres(road.lengthM)}</text></g>
  </svg>;
}

export default function CoronadoStreetsCheck() {
  const [id,select] = useState(()=>new URLSearchParams(location.search).get("checkpoint")==="cays"?423354204:first.id), [street,setStreet] = useState(""), [wide,setWide] = useState(false);
  const [repair,setRepair]=useState(()=>{
    const key=new URLSearchParams(location.search).get("checkpoint")??(location.protocol==="file:"?"cays-crossings":"");
    return ["cays-crossings","cays-bay","cays-underpass"].includes(key)?key:"";
  });
  const node=nodes.get(id)!, local=nodeRoads(node);
  const cays=id===423354204 || id===5349401;
  const photo=cays && !wide && network.caysPassage;
  const caysTraces=streetGrid.roads.filter(r=>r.tlid===636005456 || r.tlid===195709648).map(r=>r.points);
  const [profileId, setProfile] = useState<number>();
  const selectedRoad=local.find(r=>r.tlid===profileId) ?? local[0];
  const inventory=network.laneInventory.edges.find(e=>e.tlid===selectedRoad.tlid);
  const roadHeading=(r:Road) => {
    const next=r.from===id?r.samples[1]:r.samples.at(-2)!;
    return compass(next.x-node.point[0],next.z-node.point[1]);
  };
  const paths=network.turns.filter(t => t.node===id);
  const approaches=network.approaches.filter(a => a.node===id ||
    (a.node===null && Math.hypot(a.point[0]-node.point[0],a.point[1]-node.point[1])<45));
  const options=useMemo(() => street ? [...(byStreet.get(street) ?? [])].map(id=>nodes.get(id)!)
    .filter(n=>nodeRoads(n).length!==2 || new Set(nodeRoads(n).map(r=>r.name)).size>1) : [],[street]);
  const area=useMemo(()=>street?bounds(streetGrid.roads.filter(r=>r.name===street).flatMap(r=>r.points),90):allBounds,[street]);
  const [x,z]=node.point;
  const labels = new Map<string,{x:number,z:number}>();
  for (const road of local) {
    if(!road.name || labels.has(road.name))continue;
    const inOrder=road.from===node.id?road.samples:[...road.samples].reverse();
    const target=inOrder.find(p=>Math.hypot(p.x-x,p.z-z)>=65) ?? inOrder.at(-1)!;
    const dx=target.x-x,dz=target.z-z,dist=Math.hypot(dx,dz);
    if(dist>15)labels.set(road.name,{x:x+dx*Math.min(1,84/dist),z:z+dz*Math.min(1,84/dist)-4});
  }
  const elevations=local.flatMap(r => {
    const point=r.from===id ? r.samples[0] : r.samples.at(-1)!;
    return point.navd88===null ? [] : [point.navd88];
  });
  function pick(next:number) {select(next);setWide(false);}
  function focusStreet(name:string) {
    setStreet(name);
    if(name) {
      const possible=[...byStreet.get(name)!].map(id=>nodes.get(id)!);
      select((possible.find(n=>n.roads.length>=3) ?? possible[0]).id);
    }
    setWide(true);
  }
  if(repair)return <CaysBayRepairReview initial={repair} back={()=>{pick(423354204);setRepair("");}}/>;
  return <main className="cs-review" aria-label="Coronado street review">
    <header><div><p>World Editor / Road survey</p><h1>Coronado streets</h1></div>
      {location.protocol !== "file:" && <a href="#coronado-island">Orange Avenue review</a>}</header>
    <div className="cs-layout"><section className="cs-map-pane" aria-label="Street alignment">
      <div className="cs-mapbar"><span>Silver Strand &amp; Coronado</span>
        <button aria-pressed={wide} onClick={()=>setWide(!wide)}>{wide ? "Zoom to junction" : "Show area"}</button></div>
      {photo ? <CaysPassageMap key={id} passage={photo} traces={caysTraces} sourceZ={z}/> : <svg aria-label="Surveyed street alignments. Select a street node on the map." viewBox={wide?area:[x-185,z-185,370,370].join(" ")}
        onClick={e=>{
          const matrix=e.currentTarget.getScreenCTM();
          if(!matrix)return;
          const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
          const radius=18/Math.max(.001,matrix.a);
          let nearest:Node|undefined,gap=radius;
          for(const n of network.nodes) {
            const d=Math.hypot(n.point[0]-p.x,n.point[1]-p.y);
            if(d<gap){gap=d;nearest=n;}
          }
          if(nearest)pick(nearest.id);
        }}>
        <path className="cs-base" d={villagePath}/><path className="cs-strand" d={strandPath}/>
        {local.map(r=><path key={r.tlid} className="cs-selected" d={lines.get(r.tlid)}/>)}
        {!wide && paths.map(t=><path key={t.from+"-"+t.to} className="cs-turn" d={svgPath(t.points)}/>)}
        {!wide && [...labels].map(([name,p])=><text key={name} x={p.x} y={p.z} textAnchor="middle" className="cs-roadlabel">{name}</text>)}
        <circle cx={x} cy={z} r={wide?Math.max(5,Number(area.split(" ")[3])/145):5} className="cs-marker"/>
      </svg>}
      {!photo && <footer><span><i/> Street trace</span><span><i/> Selected arms</span><span><i/> Reviewed movement</span><b>↑ N</b></footer>}
    </section>
    <section className="cs-detail" aria-label="Junction details">
      <nav aria-label="Route checkpoints" className="cs-checkpoints">{[
        {label:"7th",id:network.approaches.find(a=>a.junction==="7th" && a.road==="75" && a.direction==="NB")?.node},
        {label:"Rainbow",id:network.approaches.find(a=>a.junction==="Rainbow" && a.road==="75" && a.direction==="NB")?.node},
        {label:"Cays",id:423354204},{label:"Orange & 4th",id:first.id}
      ].map(stop=>stop.id && <button key={stop.label} aria-pressed={id===stop.id} onClick={()=>{setStreet("");pick(stop.id!);}}>{stop.label}</button>)}
        <button onClick={()=>setRepair("cays-crossings")}>Strand crossings</button>
        <button onClick={()=>setRepair("cays-bay")}>Bay Road repair</button></nav>
      <label>Find a street<select value={street} onChange={e=>focusStreet(e.target.value)}><option value="">All streets</option>
        {streetNames.map(name=><option key={name}>{name}</option>)}</select></label>
      {options.length>0 && <label>Junction on {street}<select value={options.some(n=>n.id===id)?id:""} onChange={e=>pick(Number(e.target.value))}>
        <option value="" disabled>Choose a junction</option>{options.map(n=><option key={n.id} value={n.id}>{title(n)} · {n.id}</option>)}</select></label>}
      <p className="cs-kicker">{cays?"Silver Strand Boulevard":"Selected junction"}</p><h2>{cays?"Coronado Cays":title(node)}</h2>
      <dl><dt>Ground elevation</dt><dd>{elevations.length ? Math.min(...elevations).toFixed(2)+" m NAVD88" : "Held for surface survey"}</dd>
        {cays && network.caysPassage ? <><dt>Northbound through lanes</dt><dd>2</dd></> : <><dt>Reviewed movements</dt><dd>{paths.length}</dd></>}</dl>
      {cays && <aside className="cs-hold"><strong>Northbound handoff at the Cays</strong>
        <p>{network.caysPassage && network.routes.ninthToOrange
          ? "The route from 9th to Orange follows the median-side lane through the Cays and past the pedestrian underpass. Open Strand crossings to inspect both lanes and their elevations."
          : "The northbound carriageway needs a verified lane trace to connect the two source records."}</p>
        <button onClick={()=>pick(id===423354204?5349401:423354204)}>Inspect the other end</button></aside>}
      {cays && <details className="cs-installed"><summary>Original Free Drive surface</summary>
        <p>Before the repair, pavement reached these lane centers at the following one-metre samples.</p>
        <dl>{([["Median-side lane",installedCays.profiles.innerLane.center],["Bay-side lane",installedCays.profiles.outerLane.center]] as const)
          .map(([label,record])=><div key={label}><dt>{label}</dt><dd>{record.road} / {record.probes}</dd></div>)}</dl>
        <small>Frozen room {installedCays.normalManifestSha256.slice(0,8)} · Other samples encountered terrain or an opening.</small>
      </details>}
      <h3>Inspect adjoining streets</h3>
      <div className="cs-neighbors">{local.map(r=>{
        const dest=inspectAlong(node,r), next=r.from===id?r.samples[1]:r.samples.at(-2)!;
        return <button key={r.tlid} disabled={dest.id===id} onClick={()=>pick(dest.id)}><span><strong>{r.name || "Unnamed road"}</strong>
          <small>{title(dest)}</small></span><b>{compass(next.x-x,next.z-z)}</b></button>;
      })}</div>
      <h3>Lanes and turns</h3>
      {cays && network.caysPassage ? <p className="cs-evidence">Both measured lanes continue north through this section. The next ramps and turns have separate connections.</p> : approaches.length ? approaches.map((a,i)=><p className="cs-evidence" key={i}><strong>{a.road==="75"?"SR 75":a.road} · {a.direction}</strong><br/>
        {a.lanes ? a.lanes.map(code=>(laneNames[code] ?? code)).join(" / ") : "Lane count requires review"}{a.auxiliary ? " · "+(a.junction==="7th" && a.direction==="SB"?"Exit toward Old Palm":a.auxiliary) : ""}
        {a.forbidden.length>0 && <><br/>Prohibited: {a.forbidden.join(", ")}</>}
        {a.node===null && <><br/>Nearby reference; source-node match pending</>}</p>) :
        <p className="cs-evidence">{paths.length ? "Highlighted turns follow a reviewed route. Lane counts still require an approach survey." :
        "Lane counts and turning permissions require an approach survey."}</p>}
      <h3>Elevation coverage</h3>
      {local.map(r=><p className="cs-coverage" key={r.tlid}><span>{r.name || "Unnamed road"} · {compass((r.from===id?r.samples[1]:r.samples.at(-2)!).x-x,(r.from===id?r.samples[1]:r.samples.at(-2)!).z-z)}</span>
        <strong>{metres(r.gradeSpans.reduce((sum,[a,b])=>sum+b-a,0))} of {metres(r.lengthM)}</strong></p>)}
      <label className="cs-profile-select">Elevation profile
        <select value={selectedRoad.tlid} onChange={e=>setProfile(Number(e.target.value))}>{local.map(r=>
          <option key={r.tlid} value={r.tlid}>{r.name || "Unnamed road"} · {roadHeading(r)}</option>)}</select>
      </label>
      <GradeProfile road={selectedRoad}/>
      {selectedRoad.gradeSources.length>0 && <p className="cs-evidence">Elevation source · {[...new Set(selectedRoad.gradeSources.map(s=>s.source==="county"?"2014–17 county lidar":"2024 lidar"))].join(" / ")}</p>}
      {inventory && <p className="cs-evidence"><strong>{inventory.throughTotal} through lanes</strong> · {inventory.scope==="one-way-facility"?"one-way roadway":"both directions combined"} · 2023 highway inventory</p>}
      <p className="cs-evidence">County road inventory · {selectedRoad.access.replaceAll("-"," ")}</p>
      <p className="cs-note">Street traces follow Census road edges. Elevations sample lidar terrain. Vehicle access, pavement width and bridge decks need their own evidence.</p>
    </section></div></main>;
}
