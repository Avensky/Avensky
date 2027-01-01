import { useMemo, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { terrainOutline } from "../document/terrainGrid.ts";
import { corridorPavement } from "../roads/streetCorridor.ts";
import "./corridorReview.css";

type Builder = typeof import("../roads/coronadoCorridor.ts").buildCoronadoCorridor;
type Island = ReturnType<typeof import("../roads/coronadoIslandPavement.ts").buildCoronadoIslandPavement>;
type Approach = Parameters<Builder>[0] | "strand" | Island["direction"];
type Corridor = ReturnType<Builder>;
type Strand = ReturnType<typeof import("../roads/strandCorridor.ts").buildStrandCorridor>;
const approaches={northbound:"I-5 North",southbound:"I-5 South",strand:"9th → Orange",toBridge:"Orange → Bridge",fromBridge:"Bridge → Orange"} as const;

function RouteTrace({route}:{route:Corridor|Strand}) {
  // Project X/Z in native metres, north up. Each guide ends at its own
  // endpoint so a missing link can never appear as a straight road.
  let west=Infinity, north=Infinity, east=-Infinity, south=-Infinity;
  function include(x:number,z:number) {
    west=Math.min(west,x); east=Math.max(east,x);
    north=Math.min(north,z); south=Math.max(south,z);
  }
  const sections=route.sections.filter(s=>s.guide.length);
  if(!sections.length)return null;
  const strand=!("holds" in route);
  const holds=strand?[]:route.holds;
  for(const s of sections)for(const [x,,z] of s.guide)include(x,z);
  for(const h of holds)include(h.x,h.z);
  const scale=Math.min(72/Math.max(1,east-west),160/Math.max(1,south-north));
  const X=(x:number)=>44+(x-(east+west)/2)*scale;
  const Y=(z:number)=>102+(z-(south+north)/2)*scale;
  const [start,,startZ]=sections[0].guide[0], [end,,endZ]=sections.at(-1)!.guide.at(-1)!;
  const labelX=(x:number)=>Math.min(75,Math.max(13,X(x)));
  const label=strand?"Palm at 9th Street via Silver Strand to Orange Avenue, north up":"Generated route from I-5 to Imperial Beach, north up";
  return <svg className="ww-route-overview" viewBox="0 0 88 204" role="img" aria-label={label}>
    {sections.map((s,i)=><polyline key={i} fill="none" stroke={i%2?"#82b8eb":"#77d9ce"} strokeWidth="3"
      strokeLinejoin="round" points={s.guide.map(([x,,z])=>X(x).toFixed(2)+","+Y(z).toFixed(2)).join(" ")}>
      <title>{s.name}</title>
    </polyline>)}
    <g fill="#edeee9" fontSize="12" fontWeight="700" textAnchor="middle">
      <circle cx={X(start)} cy={Y(startZ)} r="2.5"/>
      <circle cx={X(end)} cy={Y(endZ)} r="2.5"/>
      <text x={labelX(start)} y={Y(startZ)+(strand?17:-9)}>{strand?"9th":"I-5"}</text>
      <text x={strand?Math.max(25,X(end)):labelX(end)} y={Y(endZ)+(strand?-9:17)}>{strand?"Orange":"IB"}</text>
    </g>
    {holds.map((h,i)=><path key={i} d="M0 -4L4 0L0 4L-4 0Z" fill="#f4c376" stroke="#091623"
      transform={"translate("+X(h.x)+" "+Y(h.z)+")"}><title>{h.name}</title></path>)}
  </svg>;
}

function StrandReview({route}:{route:Strand}) {
  return <>
    <div className="ww-corridor-overview">
      <RouteTrace route={route}/>
      <div role="status">
        <p><strong>{(route.lengthM/1000).toFixed(2)} km</strong>Palm at 9th Street to Orange Avenue</p>
        <p>Stay in either through lane at Delaware for Silver Strand. The two left lanes lead to the beach.</p>
      </div>
    </div>
    <table>
      <caption>Northbound via Silver Strand</caption>
      <thead><tr><th scope="col">Section</th><th scope="col">Start (km)</th><th scope="col">Length (km)</th></tr></thead>
      <tbody>{route.sections.map(s=><tr key={s.name}>
        <th scope="row">{s.name}</th>
        <td>{(s.startM/1000).toFixed(2)}</td><td>{(s.lengthM/1000).toFixed(2)}</td>
      </tr>)}</tbody>
    </table>
  </>;
}

// Inspect a joint from the same generated pavement and lane ribbons as
// the offline build. Avoid generating 18 km of paint for a small viewport.
function JointPlan({route}:{route:Corridor}) {
  const [joint,select]=useState(5);
  const {guide,startM}=route.sections[joint];
  const [x,,z]=guide[0];

  return <div className="ww-joint-plan">
    <label>Inspect
      <select value={joint} onChange={e=>select(Number(e.target.value))}>
        {route.sections.slice(1).map((s,i)=><option value={i+1} key={s.name}>{s.name}</option>)}
      </select>
    </label>
    <PavementView route={route} station={startM} x={x} z={z}/>
    <small>Teal follows the test lane from {route.sections[joint-1].name}.</small>
  </div>;
}

function PavementView({route,station,x,z}:{route:Corridor|Island;station:number;x:number;z:number}) {
  const pieces=useMemo(()=>Array.from(corridorPavement(route,station-90,station+90)),[route,station]);
  return <svg role="img" aria-label="Generated pavement at the selected transition, north up"
      viewBox={[x-64,z-44,128,88].join(" ")}>
      {"streets" in route && route.streets.map(street=><polyline key={street.tlid} points={street.points.map(p=>p.join(",")).join(" ")}
        stroke="#708493" strokeWidth=".9" fill="none"/> )}
      {pieces.flatMap(({built})=>built.objects.map(o=><polygon key={o.id}
        points={terrainOutline(o).join(" ")} fill={o.color} stroke={o.color} strokeWidth={o.solid ? .05 : .16}/>))}
      {pieces.map(({input,travel})=><polyline key={input.id} fill="none" stroke="#70f6e1"
        strokeWidth="1" points={travel.map(([a,,b])=>a+","+b).join(" ")}/>)}
    </svg>;
}

function IslandReview({route}:{route:Island}) {
  const turn=route.direction==="toBridge"?"orange-4th":"orange-3rd";
  const [selected,select]=useState(()=>route.stops.findIndex(s=>s.id===turn));
  const stop=route.stops[selected];
  const [x,z]=stop.point;
  return <div className="ww-joint-plan">
    <p>{(route.mappedLengthM/1000).toFixed(2)} km · {route.stops.length} mapped stops</p>
    <label>Inspect intersection
      <select value={selected} onChange={e=>select(Number(e.target.value))}>
        {route.stops.map((s,i)=><option key={s.id} value={i}>{s.name}</option>)}
      </select>
    </label>
    <PavementView route={route} station={stop.pavementM} x={x} z={z}/>
    <div className="ww-action-row">
      <WorldButton disabled={selected===0} onPress={()=>select(selected-1)}>Previous</WorldButton>
      <WorldButton disabled={selected===route.stops.length-1} onPress={()=>select(selected+1)}>Next</WorldButton>
    </div>
    <p>{stop.note??stop.name} {stop.signal?"Documented traffic signal.":""}</p>
    <small>Gray shows surveyed streets. Teal follows a generated lane. Lane widths, approaches and grades are estimates. Orange Avenue has a gap in the installed pavement.</small>
  </div>;
}

function Review({route}:{route:Corridor}) {
  const count=route.holds.length;
  return <>
    <div className="ww-corridor-overview">
      <RouteTrace route={route}/>
      <div role="status">
        <p><strong>{(route.lengthM/1000).toFixed(2)} km</strong>Generated length</p>
        <p><strong>{route.maxGradePct.toFixed(1)}%</strong>Estimated peak grade</p>
        <p className="ww-corridor-verdict">{count ? count+(count===1?" hold":" holds") : "No geometry holds"}</p>
        <p>Last native check failed · Drive blocked</p>
      </div>
    </div>
    <JointPlan route={route}/>
    {count>0 && <ul aria-label="Locations to review">{route.holds.map((h,i)=><li key={i}>{h.name}</li>)}</ul>}
    <table>
      <caption>Estimated travel lanes</caption>
      <thead><tr><th scope="col">Section</th><th scope="col">To IB</th><th scope="col">Opposing</th></tr></thead>
      <tbody>{route.sections.map((s,i)=><tr key={i}>
        <th scope="row">{s.name}<small>{Math.round(s.lengthM).toLocaleString("en-US")} m</small></th>
        <td>{s.lanes}</td><td>{s.opposing}</td>
      </tr>)}</tbody>
    </table>
  </>;
}

export function CorridorReview() {
  const [approach,setApproach]=useState<Approach>("northbound");
  const [route,setRoute]=useState<Corridor|Strand|Island|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function generate() {
    setBusy(true);
    setRoute(null);
    setError("");
    try {
      if(approach==="toBridge" || approach==="fromBridge") {
        const {buildCoronadoIslandPavement}=await import("../roads/coronadoIslandPavement.ts");
        setRoute(buildCoronadoIslandPavement(approach));
      } else if(approach==="strand") {
        const {buildStrandCorridor}=await import("../roads/strandCorridor.ts");
        setRoute(buildStrandCorridor());
      } else {
        const {buildCoronadoCorridor}=await import("../roads/coronadoCorridor.ts");
        setRoute(buildCoronadoCorridor(approach));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to generate the corridor.");
    } finally {
      setBusy(false);
    }
  }

  return <details className="ww-corridor">
    <summary>Silver Strand and Coronado routes</summary>
    <a href="/?ib-loop-check#coronado-streets" target="_blank" rel="noreferrer">Inspect street grades, junctions and lane evidence</a>
    <a href="/?ib-loop-check#coronado-island" target="_blank" rel="noreferrer">Inspect Orange Avenue intersections and the Coronado Bridge approach</a>
    {approach==="strand" && <a href="/?ib-loop-check&checkpoint=cays#coronado-streets" target="_blank" rel="noreferrer">Inspect and export the measured Cays northbound lanes</a>}
    <div className="ww-corridor-tools">
      <p>{approach==="toBridge" || approach==="fromBridge" ?
        "Inspect the island carriageways and the bridge turn in World Builder." : approach==="strand"?"Follow Palm Avenue west from 9th Street, then take Silver Strand north to Orange Avenue.":"Take the Coronado Bridge from I-5 and follow Silver Strand to Imperial Beach."} Previewing leaves the world unchanged.</p>
      <div className="ww-action-row" role="group" aria-label="Route">
        {(Object.keys(approaches) as Approach[]).map(side=>
          <WorldButton key={side} selected={approach===side} disabled={busy} onPress={()=>{
            if(side!==approach){setApproach(side);setRoute(null);setError("");}
          }}>{approaches[side]}</WorldButton>)}
      </div>
      <WorldButton className="ww-primary" disabled={busy} onPress={()=>void generate()}>
        {busy?"Generating…":"Generate corridor"}
      </WorldButton>
      {error && <p role="alert">{error}</p>}
      {route && ("centered" in route?<IslandReview route={route}/>:"holds" in route?<Review route={route}/>:<StrandReview route={route}/>)}
    </div>
  </details>;
}
