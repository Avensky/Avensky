import { installTransit,useTransit } from "../scene/transitPack";
import { useEffect,useMemo,useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { LayoutObject,WorldLayout } from "../document/layoutDocument";
import { alpineAlignment,north,radius,south } from "../generation/alpineAlignment";
import { alpineLandscape } from "../generation/alpineCircuit";
import type { AlpineRecipe } from "../generation/alpineTerrain";
import { hasLegacyAlpineStarts, repairAlpine } from "../generation/repairAlpine";
import { useWorldProjectStore } from "../state/worldProjectStore";
import { rebuildSummit } from "../generation/rebuildSummit";
import { summitPath,summitSplit } from "../generation/summitTrail";
import { appendTransport,roadSocket } from "../generation/transport";
import { modelAsset,modelSolid,transportAssets } from "../models/modelCatalog";
import { installTransport,useTransportKit } from "../models/transportArt";
import { layoutAction,useLayoutStore } from "../state/layoutStore";

function TransitInstaller(){
  const {files,busy,message}=useTransit();
  useEffect(()=>{void installTransit();},[]);
  return <>
    <h3>Detailed streets and transport</h3>
    <p className="ww-note" role="status">{message || (busy?"Checking scenery…":files
      ?"Installed on this browser · Use Auto detail"
      :"Parking decks, inlet bridge, downtown tunnel, asphalt, airliners and yachts · Private to this browser")}</p>
    {files?<WorldButton disabled={busy} onPress={()=>void installTransit(null)}>Remove transit scenery</WorldButton>:
      <label className="ww-field"><span>Avensky-Transit.zip</span>
        <input type="file" accept=".zip" disabled={busy} onChange={e=>{
          const file=e.target.files?.[0];
          if(file)void installTransit(file);
          e.target.value="";
        }}/></label>}
  </>;
}

export function TransportInstaller() {
  const {kit,busy,message}=useTransportKit();
  return <>
    <TransitInstaller/>
    <h3>Individual structural pieces</h3>
    <p className="ww-note" role="status">{message || (busy?"Checking geometry…":kit?"Local geometry installed":"Structural preview · install geometry on this device for close views")}</p>
    {kit?<WorldButton disabled={busy} onPress={()=>void installTransport(null)}>Remove local geometry</WorldButton>:
      <label className="ww-field"><span>Avensky-Structures.zip</span>
        <input type="file" accept=".zip" disabled={busy} onChange={e=>{
          const file=e.target.files?.[0];
          if(file) void installTransport(file);
          e.target.value="";
        }}/></label>}
  </>;
}

export function SnapTransport({doc,item,focus}:{doc:WorldLayout;item:LayoutObject;focus:()=>void}) {
  const [deck,setDeck]=useState(0),[start,setStart]=useState(false),[reverse,setReverse]=useState(false);
  const [index,setIndex]=useState(0);
  const paths=item.model && modelAsset(item.model.asset)?.paths;
  if(!item.model || !item.solid || !paths || !modelSolid("floor",item.model)) return null;
  const socket=roadSocket(item,!start,deck);
  const options=transportAssets.flatMap(asset=>asset.paths?.flatMap((path,i)=>
    Math.abs(path.width-socket.width)<.025?[{asset,i}]:[])??[]);
  const next=options[index]??options[0];
  return <>
    <h3>Connect a piece · {socket.width.toFixed(2)} m</h3>
    <div className="ww-card-grid">
      {paths.length>1 && paths.map((_,i)=><WorldButton key={i} selected={deck===i} onPress={()=>{setDeck(i);setIndex(0);}}>{i?"Upper road":"Lower road"}</WorldButton>)}
      <WorldButton onPress={()=>setStart(!start)}>{start?"From start":"From end"}</WorldButton>
      <WorldButton selected={reverse} onPress={()=>setReverse(!reverse)}>{reverse?"Reversed":"Forward"}</WorldButton>
    </div>
    {next?<><p className="ww-note">{next.asset.collection} · {next.asset.label}{next.asset.paths!.length>1?(next.i?" · upper":" · lower"):""}</p>
      <div className="ww-card-grid">
        <WorldButton onPress={()=>setIndex((index+options.length-1)%options.length)}>Previous</WorldButton>
        <WorldButton onPress={()=>setIndex((index+1)%options.length)}>Next</WorldButton>
      </div>
      <WorldButton onPress={()=>layoutAction(()=>{
        const updated=appendTransport(doc,item,next.asset.id,deck,start,reverse,next.i);
        const store=useLayoutStore.getState();
        store.commit(updated,"Connected "+next.asset.label);
        store.select(updated.objects.at(-1)!.id);
        focus();
      })}>Snap to road</WorldButton></>:<p className="ww-note">No matching road width. Reset scale or build a transition.</p>}
  </>;
}

function AlpinePlan({seed,biome,switchbacks}:Pick<AlpineRecipe,"seed"|"biome"|"switchbacks">) {
  const path=useMemo(()=>switchbacks
    ? alpineLandscape({seed,biome,switchbacks,levels:2,flicker:false},true).terrain.alignment
    : alpineAlignment(seed),[seed,biome,switchbacks]);
  const steepest = path.slice(1).reduce((max,[x,y,z],i)=>{
    const [a,b,c]=path[i];
    return Math.max(max,100*Math.abs(y-b)/Math.hypot(x-a,z-c));
  },0);
  const length=path.reduce((sum,[x,y,z],i)=>{
    const next=path[(i+1)%path.length];
    return sum+Math.hypot(next[0]-x,next[1]-y,next[2]-z);
  },0);
  const crest=Math.round(Math.max(...path.map(p=>p[1])));
  // Rotate the plan to fit the wide panel. The garage is on the east side.
  const padding=24, left=south-radius-padding, top=Math.min(...path.map(p=>p[0]))-padding;
  const garage=south+6, bridge=south+12, tunnel=bridge+240;
  return <div className="ww-road-plan">
    <svg role="img" aria-label={switchbacks ? "Alpine Circuit with two mountain switchbacks, viaduct, tunnel and parking" : "Alpine Circuit with a hillside return, viaduct, tunnel and parking"}
      viewBox={[left,top,north+radius+padding-left,100-top].join(" ")}>
      <polygon points={path.map(([x,,z])=>z+","+x).join(" ")} fill={biome==="desert"?"#81513a":biome==="hills"?"#516237":"#234039"} stroke="#edf2e8" strokeWidth="10" strokeLinejoin="round"/>
      <path d={"M"+bridge+" 0H"+tunnel} stroke="#62d5ff" strokeWidth="14"/>
      <path d={"M"+tunnel+" 0H"+north} stroke="#fdbe57" strokeWidth="14" strokeDasharray="20 6"/>
      <g transform={"translate("+garage+" 0)"}>
        <path d="M0 0V40" stroke="#edf2e8" strokeWidth="10"/>
        <rect x="-30" y="24" width="60" height="60" rx="9" fill="#edf2e8"/>
        <text y="72" textAnchor="middle" fill="#16332b" fontWeight="bold" fontSize="48">P</text>
      </g>
    </svg>
    <strong>{(length/1000).toFixed(2)} km loop · {crest} m crest</strong>
    {switchbacks && <p className="ww-note">2 hairpins · {steepest.toFixed(1)}% max grade</p>}
    <p className="ww-note">Blue viaduct · Gold tunnel · P garage</p>
  </div>;
}

function SummitPlan({seed,biome}:Pick<AlpineRecipe,"seed"|"biome">) {
  const {bend,ridge,runout}=useMemo(()=>summitPath(seed,biome),[seed,biome]);
  const trails=[bend,ridge.slice(0,summitSplit+1),ridge.slice(summitSplit).concat(runout.slice(1))];
  const path=[...bend,...ridge.slice(1),...runout.slice(1)];
  const length=path.slice(1).reduce((sum,[x,y,z],i)=>{
    const [a,b,c]=path[i];
    return sum+Math.hypot(x-a,y-b,z-c);
  },0);
  const crest=Math.round(Math.max(...path.map(p=>p[1])));
  const top=Math.min(...path.map(p=>p[0]))-28, end=Math.max(...path.map(p=>p[2]))+28;
  const surface=biome==="desert"?"sand":"dirt";
  return <div className="ww-road-plan">
    <svg role="img" aria-label={"Summit Crossing with a viaduct, tunnel, city underpass and "+surface+" trail back to parking"}
      viewBox={[-300,top,end+300,80-top].join(" ")}>
      <polygon points={path.map(([x,,z])=>z+","+x).join(" ")+" -220,0"} strokeLinejoin="round"
        fill={biome==="desert"?"#81513a":biome==="hills"?"#516237":"#234039"} stroke="#edf2e8" strokeWidth="10"/>
      <path d="M-215 0H25" stroke="#62d5ff" strokeWidth="14"/>
      <path d="M25 0H280" stroke="#fdbe57" strokeWidth="14" strokeDasharray="20 6"/>
      <path d="M336 -56V56" stroke="#83939d" strokeWidth="14"/>
      <rect x="-285" y="-30" width="60" height="60" rx="9" fill="#edf2e8"/>
      <text x="-255" y="17" textAnchor="middle" fill="#16332b" fontWeight="bold" fontSize="48">P</text>
      {trails.map((points,i)=>{
        // Match the midpoint segment used by the dashboard and HUD.
        const k=Math.floor((points.length-1)/2), [x,,z]=points[k], [u,,v]=points[k+1];
        return <circle key={i} cx={(z+v)/2} cy={(x+u)/2} r="12" fill="#16332b" stroke="#edf2e8" strokeWidth="6"/>;
      })}
    </svg>
    <strong>{(length/1000).toFixed(2)} km {surface} return · {crest} m crest</strong>
    <p className="ww-note">Blue viaduct · Gold tunnel · Circles mark GPS stops</p>
  </div>;
}

function MountainRebuild({circuit,done}:{circuit:boolean;done:()=>void}) {
  const doc=useLayoutStore(s=>s.doc);
  const [error,setError]=useState("");
  if(!doc) return null;
  if(circuit ? !hasLegacyAlpineStarts(doc) : !/^Summit Crossing · \d{1,10}$/.test(doc.title) ||
    !doc.objects.some(o=>o.id==="city-crossing") || doc.objects.some(o=>o.id==="summit-ridge")) return null;
  return <>
    <h3>Current project</h3>
    <p className="ww-note">{circuit
      ? "Space the two starts for a shared drive. Large original projects also get a smaller save that fits a live test."
      : "Add the ridge loop and refresh the slopes using this map’s seed. Keep the garage and bays. Undo restores the crossing."}</p>
    <WorldButton onPress={()=>{
      const store=useLayoutStore.getState();
      if(store.doc!==doc) return;
      if(layoutAction(()=>{
        if(circuit) {
          const projects=useWorldProjectStore.getState();
          const project=projects.projects.find(row=>row.id===projects.activeProjectId);
          store.commit(repairAlpine(doc,project?.template),"Alpine starts repaired. Undo restores the previous circuit.");
        } else store.commit(rebuildSummit(doc),"Summit Crossing rebuilt. Undo restores the previous landscape.");
      })) done();
      else setError(useLayoutStore.getState().status);
    }}>{circuit?"Repair Alpine starts":"Rebuild this crossing"}</WorldButton>
    {error && <p className="ww-note" role="alert">{error}</p>}
    <h3>Separate project</h3>
  </>;
}

export function PassGenerator({circuit,create,done}:{circuit:boolean;create:(recipe:AlpineRecipe)=>void;done:()=>void}) {
  const [biome,setBiome]=useState<AlpineRecipe["biome"]>("forest"),[levels,setLevels]=useState<1|2>(2);
  const [outerRidges,setOuterRidges]=useState(false);
  const [switchbacks,setSwitchbacks]=useState(false);
  const [ridgeLoop,setRidgeLoop]=useState(true);
  const [openForest,setOpenForest]=useState(false);
  const forest=circuit && biome==="forest";
  const [flicker,setFlicker]=useState(false),[value,setSeed]=useState("41");
  const seed=Number(value), valid=/^\d{1,10}$/.test(value) && seed<=0xffffffff;
  return <>
    <MountainRebuild circuit={circuit} done={done}/>
    {!circuit && <>
      <div className="ww-card-grid">
        <WorldButton selected={ridgeLoop} onPress={()=>setRidgeLoop(true)}>Ridge loop</WorldButton>
        <WorldButton selected={!ridgeLoop} onPress={()=>setRidgeLoop(false)}>Point to point</WorldButton>
      </div>
    </>}
    {!valid ? <p role="alert">Enter a whole number from 0 to 4294967295.</p>
      : circuit ? <AlpinePlan seed={seed} biome={biome} switchbacks={switchbacks}/>
      : ridgeLoop ? <SummitPlan seed={seed} biome={biome}/>
      : <p className="ww-note">Garage → 240 m bridge → 255 m tunnel → city crossing</p>}
    <label className="ww-field"><span>Map seed</span><input type="number" inputMode="numeric" min={0} max={0xffffffff} step={1} aria-invalid={!valid}
      value={value} onChange={e=>setSeed(e.target.value)}/></label>
    <div className="ww-card-grid">
      <WorldButton onPress={()=>setSeed(String(valid ? (seed+1)>>>0 : 41))}>Next seed</WorldButton>
      {(["forest","hills","desert"] as const).map((b,i)=><WorldButton key={b} selected={b===biome}
        onPress={()=>setBiome(b)}>{["Forested peaks","Rolling hills","Desert ridges"][i]}</WorldButton>)}
    </div>
    {circuit && <div className="ww-card-grid">
      <WorldButton selected={switchbacks} onPress={()=>setSwitchbacks(!switchbacks)}>Switchback pass</WorldButton>
      <WorldButton selected={outerRidges} onPress={()=>setOuterRidges(!outerRidges)}>Outer ridges · +180 m</WorldButton>
      {forest && <WorldButton selected={openForest || switchbacks} disabled={switchbacks} onPress={()=>setOpenForest(!openForest)}>Open forest</WorldButton>}
    </div>}
    {forest && (switchbacks || openForest) && <p className="ww-note">{switchbacks
      ? "Open forest leaves room for the longer road and rails." : "320 more pieces available for edits."}</p>}
    <h3>Parking</h3>
    <div className="ww-card-grid">
      <WorldButton selected={levels===1} onPress={()=>setLevels(1)}>32 spaces</WorldButton>
      <WorldButton selected={levels===2} onPress={()=>setLevels(2)}>64 · Two decks</WorldButton>
    </div>
    <WorldButton selected={flicker} onPress={()=>setFlicker(!flicker)}>{flicker?"Gentle flicker":"Steady lights"}</WorldButton>
    <WorldButton className="ww-primary" disabled={!valid} onPress={()=>create({seed,biome,levels,flicker,ridgeLoop:!circuit && ridgeLoop,outerRidges:circuit && outerRidges,openForest:forest && (openForest || switchbacks),switchbacks:circuit && switchbacks})}>Create separate project</WorldButton>
    <TransportInstaller/>
  </>;
}
