import { useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import "./palmGridReview.css";

type Builder = typeof import("../roads/palmGrid.ts").buildPalmGrid;
type Grid = ReturnType<Builder>;
type Segment = Grid["segments"][number];
type Edits = Record<string,{forward:number; backward:number; center:boolean; verified:boolean}>;
type Review = {build:Builder; grid:Grid; edits:Edits};
const storage = "avensky.street-settings.palm-grid.v1";
const saturn = "saturn-palm-donax";
const confidence = {
  photo:"Photo reference", mapped:"Mapped count", estimate:"Estimate", inherited:"Suggested from a nearby segment",
  selected:"Your estimate", verified:"Verified in person",
};

function GridPlan({grid,current,choose}:{grid:Grid; current:Segment; choose:(id:string)=>void}) {
  const {segments,shore}=grid;
  const {center,profile,ring,arms,lane,island}=shore.eighth;
  const stops=shore.busStops.filter(stop=>stop.block===current.id);
  const detail=current.id.startsWith("shore-eighth") || current.id==="shore-elmEast";
  const low=Math.min(...profile.map(p=>p[1])), high=Math.max(...profile.map(p=>p[1]));
  const plot=profile.map(([d,h])=>(10+310*d/profile.at(-1)![0])+","+(56-42*(h-low)/Math.max(.1,high-low))).join(" ");
  const here=shore.blocks.findIndex(b=>b.id===current.id);
  const step=shore.blocks[here];
  const next=shore.blocks[here+1];
  const verified=shore.blocks.filter(b=>segments.some(s=>s.id===b.id && s.source==="verified")).length;
  const length=next?.startM??shore.returnM;
  const stations=step?shore.stations.filter(j=>j.distanceM>step.startM && j.distanceM<=length):[];
  // Keep both axes in metres. Labels sit clear of the traces on small screens.
  const X=(x:number)=>18+(x-2900)*.06, Z=(z:number)=>24+(z-14000)*.06;
  const points=(s:Pick<Segment,"points">)=>s.points.map(([x,z])=>X(x).toFixed(2)+","+Z(z).toFixed(2)).join(" ");
  return <>
    <svg viewBox="0 0 334 177" role="img" aria-label="Palm, Seacoast and Coronado Avenue street plan, north up">
      <g fill="none" strokeLinejoin="round">
        {segments.map(s=><polyline key={s.id} points={points(s)}
          stroke={s.installed?"#6ad9c3":"#ffbd74"} strokeDasharray={s.installed?undefined:"4 2"}
          strokeWidth={s.kind==="local"?1:2} onClick={()=>choose(s.id)}>
          <title>{s.street} · {s.from} → {s.to}</title>
        </polyline>)}
        {step && <polyline points={points({points:shore.returnGuide})} stroke="#ffbd74" strokeDasharray="2 1" pointerEvents="none"/>}
        <polyline points={points(current)} stroke="#fff" strokeWidth="4" strokeLinecap="round"/>
      </g>
      {shore.busStops.filter(b=>b.active).map(b=>
        <rect key={b.street+b.route} x={X(b.pole[0])-1.6} y={Z(b.pole[1])+(b.route===933?2:-5)}
          width="3.2" height="3" fill="#71cfff" onClick={()=>choose(b.block)}>
          <title>MTS {b.route} · {b.street}</title>
        </rect>)}
      {[current.points[0],current.points.at(-1)!].map(([x,z],i)=>
        <circle key={i} data-endpoint={i} cx={X(x)} cy={Z(z)} r="3.5" fill="#fff" stroke="#091623"/>)}
      <circle data-traffic-circle="Elm" cx={X(center[0])} cy={Z(center[1])} r="3.6" fill="#152b32" stroke="#f9dd88" strokeWidth="2"
        onClick={()=>choose("shore-eighth-elm")}><title>Elm at 8th · Traffic circle</title></circle>
      <g fill="#edf4fb" stroke="#091623" strokeWidth="3" paintOrder="stroke" fontSize="12" fontWeight="600" pointerEvents="none">
        <text x="22" y="20">Strand</text><text x="107" y="54">9th</text>
        <text x="138" y="54">Palm Ave</text><text x="187" y="23">Saturn</text>
        <text x="269" y="25">I-5</text><text x="19" y="133">Imperial Beach Blvd</text>
        <text x="164" y="133">Coronado Ave</text>
        <text transform="translate(12 111) rotate(-90)" fontSize="11">Seacoast</text>
      </g>
    </svg>
    <div className="ww-palm-key"><span>Fitted</span><span>Planned</span><span>Selected</span></div>
    <div className="ww-action-row">
      <WorldButton onPress={()=>choose("shore-eighth-elm")}>Elm &amp; 8th circle</WorldButton>
      <WorldButton onPress={()=>choose("ib-9th")}>MTS stops at 8th</WorldButton>
    </div>
    {detail && <>
      <svg viewBox="-20 -11 40 32" role="img" aria-label="Proposed one-lane traffic circle at Elm and 8th, north up">
        <g transform={"translate("+(-center[0])+" "+(-center[1])+")"} fill="none" stroke="#617482" strokeWidth={lane}>
          {arms.flatMap(({entry,exit})=>[entry,exit]).map(([a,b,c,d],i)=>
            <path key={i} d={"M"+a+" C"+b+" "+c+" "+d}/>)}
          <path d={"M"+ring.join(" L")+" Z"} strokeLinejoin="round"/>
          <circle cx={center[0]} cy={center[1]} r={island} fill="#367061" stroke="#f7eac7" strokeWidth=".22"/>
        </g>
        <path d="M-1 -5.6 L1 -6.6 V-4.6 Z M1 5.6 L-1 4.6 V6.6 Z" fill="#fff"/>
        <g fill="#edf4fb" fontSize="1.8"><text x="-18" y="-5">Elm</text><text x="5" y="16">8th</text></g>
      </svg>
      <p>8th Street · Elm to IB Blvd · {Math.round(profile.at(-1)![0])} m</p>
      <svg viewBox="0 0 334 82" role="img" aria-label="LiDAR-derived ground along 8th from Elm to Imperial Beach Boulevard">
        <path d={"M10 58 L"+plot+" L320 58 Z"} fill="#215358"/>
        <polyline points={plot} stroke="#6ad9c3" strokeWidth="2" fill="none"/>
        <g fill="#edf4fb" fontSize="11">
          <text x="10" y="74">Elm · {profile[0][1].toFixed(2)} m</text>
          <text x="320" y="74" textAnchor="end">IB Blvd · {profile.at(-1)![1].toFixed(2)} m</text>
        </g>
      </svg>
      <p>LiDAR-derived ground, vertically exaggerated. Check the inferred approach from Encina and the island radius before fitting pavement.</p>
    </>}
    {stops.map(b=><p key={b.route}>MTS {b.route} · {b.street} · {b.route===933?"Eastbound · south curb":"Westbound · north curb"}
      {b.active?" · Proposed 18 m boarding zone, sign, bench and lamp":b.clear?" · Check blocked direction":" · Check curb clearance"}</p>)}
    {stops.some(b=>b.active) && <svg viewBox="0 0 334 122" role="img" aria-label="Proposed curb layout with boarding zones, signs, benches and lights">
      <rect x="8" y="42" width="318" height="38" fill="#344859"/>
      <path d="M8 61 H326" stroke="#f1ce74" strokeDasharray="7 5"/>
      {stops.filter(b=>b.active).map(b=>{
        const x=(along:number)=>18+7*along;
        const y=b.route===933?82:40, side=b.route===933?1:-1;
        return <g key={b.route}>
          <path d={"M"+x(13)+" "+y+" h126"} stroke="#71cfff" strokeWidth="4"/>
          {[b.walk,b.boarding,...b.solids].map(s=>
            <rect key={s.id} x={x(s.along-s.width/2)} y={y+side*s.back*10-s.depth*5}
              width={7*s.width} height={10*s.depth} rx=".6"
              fill={({walk:"#317361",boarding:"#69cdb5",bench:"#cb9a68",lamp:"#ffe590",sign:"#71cfff"} as Record<string,string>)[s.kind]}>
              <title>{s.kind} · {s.width.toFixed(2)} × {s.depth.toFixed(2)} m</title>
            </rect>)}
          <text x="12" y={y+side*16+4} fontSize="12" fill="#edf4fb">MTS {b.route}</text>
        </g>;
      })}
    </svg>}
    {stops.some(b=>b.active) && <p>Green marks the proposed 1.6 m walking path and boarding pad. Gold, blue and tan show reserved lamp, sign and bench footprints. Curb positions are estimates.</p>}
    {step ? <>
      <p>Shore route · Block {here+1} of {shore.blocks.length} · {(step.startM/1000).toFixed(2)} km from Saturn · {verified} verified</p>
      <div className="ww-action-row">
        <WorldButton disabled={here===0} onPress={()=>choose(shore.blocks[here-1].id)}>Previous block</WorldButton>
        <WorldButton onPress={()=>choose((next??shore.blocks[0]).id)}>{next?"Next block":"Back to Saturn"}</WorldButton>
      </div>
      {stations.length>0 && <p>Mapped junctions · {stations.map(j=>{
        const names=[...new Set(j.arms.map(a=>a[0]).filter(name=>name!==current.street))];
        return names.join(" / ")+" ("+j.shape+")";
      }).join(" · ")}</p>}
      <p>{current.fieldCheck??"Check lane changes and turn pockets west of Saturn."}</p>
      {current.street==="Imperial Beach Blvd" && current.to==="Seacoast Dr" && <p>Turn right onto Seacoast Drive before the beach access.</p>}
      {current.street==="Seacoast Dr" && current.to==="Palm Ave" && <p>Turn right onto Palm Avenue. Check the join at the beach.</p>}
      {!next && <p>Check the return north on 7th to eastbound SR 75 and Palm at 9th. The beach fork runs west only.</p>}
      {shore.blocked.length>0 && <p role="alert">Check travel direction on {shore.blocked.length} route segments.</p>}
    </> : <WorldButton onPress={()=>choose(shore.blocks[0].id)}>Review shore route · {(shore.lengthM/1000).toFixed(2)} km</WorldButton>}
  </>;
}

function Counts({road,save,reset}:{road:Segment; save:(v:Edits[string])=>void; reset:()=>void}) {
  const oneWay=["ramp","freeway","fork"].includes(road.kind);
  const [forward,setForward]=useState(road.lanes?.forward.toString()??"");
  const [backward,setBackward]=useState(road.lanes?.backward.toString()??(oneWay?"0":""));
  const [center,setCenter]=useState(road.lanes?.center??false);
  const [verified,setVerified]=useState(road.source==="verified");
  const locked=road.source==="verified" && verified;
  const shared=+forward>0 && +backward>0;
  const valid=forward!=="" && backward!=="" && +forward + +backward>0;
  const options=[0,1,2,3,4].map(n=><option key={n} value={n}>{n}</option>);
  return <div className="ww-palm-counts">
    <p role="status">{road.installed?"Fitted street":"Planned street"} · {road.lanes?confidence[road.source]:"Needs a lane count"}</p>
    {road.palmAccess==="right-in-out" && <p>Right turns only to and from {road.from==="Palm"?"eastbound":"westbound"} Palm Avenue.</p>}
    {road.raisedMedian && <p>The raised median runs continuously between 16th Street and Saturn Boulevard.</p>}
    {road.id==="south-outer-rd" && <p>Two through lanes each way. Approaching Hollister westbound or Outer Road eastbound,
      a left pocket opens and a right lane crosses the bike markings to I-5. Three lanes reach the light.</p>}
    {road.bikes && <p>Bike lanes run along both curbs. {center && shared && "The shared center lane becomes a left-turn pocket at each approach."}</p>}
    {road.queue && <p>At Palm, Saturn has {road.queue.forward} southbound and {road.queue.backward} northbound lanes.
      The four approaching lanes are modeled as two left turns, one through and one right turn.
      The counts below apply beyond the turn pockets.</p>}
    {road.stopLines && <p>At the fitted stop lines, Coronado has {road.stopLines.westbound} westbound
      and {road.stopLines.eastbound} eastbound lanes, each including a left turn.
      Hollister has {road.stopLines.northbound} northbound lanes and the I-5 exit has {road.stopLines.southbound} southbound lanes.
      The counts below cover through lanes across the junction.</p>}
    {road.splitRamp && <p>Coronado signal · {road.splitRamp.approaching.length} lanes approaching,
      {" "}{road.splitRamp.receiving.length} returning. Across the avenue, {road.splitRamp.entrance.lanes.length} lanes
      enter I-5 North beside {road.splitRamp.exit.lanes.length} exit lanes. The island and offset are estimated.</p>}
    {road.id==="exitCoronadoNB" && <p>Exit 4 opens into a left onto westbound Coronado and a right onto eastbound Coronado. The upstream lane count and taper are estimates.</p>}
    {road.id==="exitCoronadoSB" && <p>Exit 4 widens from one lane to two, then three. At the stop line, from the driver's left,
      turn left across I-5, continue straight to Hollister St or turn right toward Imperial Beach.
      The westbound route continues to Saturn. The eastbound route crosses the bridge to Outer Road. Taper lengths and grade are estimated.</p>}
    <label>{road.approach?"Entry lanes from "+road.from:"Through to "+road.to}
      <select value={forward} disabled={locked} onChange={e=>setForward(e.target.value)}>
        <option disabled value="">Set</option>{options}
      </select>
    </label>
    {!oneWay && <>
      <label>Through to {road.from}
        <select value={backward} disabled={locked} onChange={e=>setBackward(e.target.value)}>
          <option disabled value="">Set</option>{options}
        </select>
      </label>
      {!road.raisedMedian && <label>Shared left-turn lane
        <input type="checkbox" disabled={locked || !shared} checked={center && shared} onChange={e=>setCenter(e.target.checked)}/>
      </label>}
    </>}
    {valid && <p>{+forward + +backward} through {+forward + +backward===1?"lane":"lanes"}{center && shared?" + 1 shared turn lane":""}</p>}
    <label>Verified in person
      <input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/>
    </label>
    <div className="ww-action-row">
      <WorldButton className="ww-primary" disabled={locked || !valid}
        onPress={()=>save({forward:+forward,backward:+backward,center:center && shared,verified})}>Apply lanes</WorldButton>
      <WorldButton disabled={locked || !["selected","verified"].includes(road.source)} onPress={reset}>Reset segment</WorldButton>
    </div>
  </div>;
}

export function PalmGridReview() {
  const [review,setReview]=useState<Review|null>(null);
  const [active,choose]=useState(saturn);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function load() {
    if(review || busy)return;
    setBusy(true);
    setError("");
    try {
      const {buildPalmGrid:build}=await import("../roads/palmGrid.ts");
      let edits:Edits={};
      try {
        const saved=JSON.parse(localStorage.getItem(storage)??"{}");
        if(!saved || typeof saved!=="object" || Array.isArray(saved))throw Error();
        build(saved);
        edits=saved;
      } catch {
        setError("Could not read local lane choices. Showing the base plan.");
      }
      setReview({build,grid:build(edits),edits});
    } catch {
      setError("Could not load the grid. Close and reopen to retry.");
    } finally {
      setBusy(false);
    }
  }
  const segments=review?.grid.segments??[];
  const road=segments.find(s=>s.id===active)??segments[0];
  const nearby=segments.filter(s=>s.street===road?.street);
  function update(value?:Edits[string]) {
    if(!review)return;
    const edits={...review.edits};
    if(value)edits[road.id]=value;else delete edits[road.id];
    try {
      const grid=review.build(edits);
      setReview({...review,grid,edits});
      setError("");
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Check the lane counts.");
      return;
    }
    try {localStorage.setItem(storage,JSON.stringify(edits));}
    catch {setError("Lane choices will last only for this session.");}
  }
  return <details className="ww-palm-grid" onToggle={e=>{if(e.currentTarget.open)void load();}}>
    <summary>Palm &amp; Coronado Avenue grid</summary>
    {busy && <p role="status">Loading street plan…</p>}
    {error && <p role="alert">{error}</p>}
    {road && review && <div className="ww-palm-tools">
      <GridPlan grid={review.grid} current={road} choose={choose}/>
      <label>Street
        <select value={road.street} onChange={e=>choose(segments.find(s=>s.street===e.target.value)!.id)}>
          {[...new Set(segments.map(s=>s.street))].map(name=><option key={name}>{name}</option>)}
        </select>
      </label>
      <label>Segment
        <select value={road.id} onChange={e=>choose(e.target.value)}>
          {nearby.map(s=><option key={s.id} value={s.id}>{s.from} → {s.to}</option>)}
        </select>
      </label>
      <p>{Math.round(road.lengthM)} m · {road.kind==="fork"?"Westbound movements only. Three lanes pass 9th. A fourth opens before Delaware.":"Through counts exclude intersection pockets and parking."}</p>
      <Counts key={JSON.stringify([road.id,road.lanes,road.source])} road={road} save={update} reset={()=>update()}/>
      {nearby.length>1 && <div className="ww-palm-nearby">
        <strong>Along {road.street}</strong>
        {nearby.map(s=><WorldButton key={s.id} selected={s.id===road.id} onPress={()=>choose(s.id)}>
          {s.from} → {s.to} · {s.approach && s.source==="photo"?"1 → 2 → 3 lanes":s.lanes?s.lanes.forward+" + "+s.lanes.backward+(s.lanes.center?" + turn":""):"Uncounted"}
          {s.source==="inherited"?" · Suggested":s.source==="verified"?" · Verified":""}
        </WorldButton>)}
      </div>}
      <a download="Palm-Coronado-Lanes.json" href={"data:application/json;charset=utf-8,"+encodeURIComponent(JSON.stringify(review?.edits,null,2))}>Export lane choices</a>
      <p>Edits suggest counts for similar segments. Verified counts stay fixed. Choices are saved on this device and leave the playable world unchanged.</p>
    </div>}
  </details>;
}
