import { useEffect, useMemo, useRef, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { WorldLayout } from "../document/layoutDocument";
import { valleyDefault, valleyLimits, varyValley, type ValleyRecipe } from "../document/valleyProfile";
import { LandscapePlacement } from "./LandscapePlacement";
import { riverValley, valleyAlignment, valleyStats } from "../generation/riverValley";
import { reviewValley } from "../generation/valleyRevision";
import { useValleyPreview } from "../state/excavationPreview";
import { useLayoutStore } from "../state/layoutStore";
import "./riverValley.css";

type Field = keyof typeof valleyLimits;
const fields: [Field,string,number][] = [
  ["offset","Bend",4], ["width","River width",2], ["bank","Bank width",2], ["peak","Ridge height",4],
];
const modes = [[0,"Stay on bank"],[2,"Upstream"],[4,"Middle"],[6,"Downstream"]] as const;
const clamp = (n:number,key:Field) => Math.max(valleyLimits[key][0],Math.min(valleyLimits[key][1],Math.round(n)));

export function ValleyPlan({recipe=valleyDefault,active,select,move,changed=[]}:{
  recipe?:ValleyRecipe;active?:number;select?:(i:number)=>void;move?:(i:number,x:number)=>void;changed?:number[];
}) {
  const rows = useMemo(()=>valleyAlignment(recipe),[recipe]);
  const drag = useRef<{i:number;y:number;start:number;id:number} | null>(null);
  const ribbon = (size:(r:typeof rows[number])=>number) => [1,-1].flatMap(sign=>
    (sign===1 ? rows : rows.slice().reverse()).map(r=>r.z+","+(-r.x+sign*size(r)))).join(" ");
  const line = (bridge:boolean) => rows.filter(r=>!bridge || r.bridge).map(r=>r.z+","+-r.road[0]).join(" ");
  return <svg className="rv-plan" viewBox="-262 -140 524 280" role="img" aria-label="River bends with a white road and gold bridge"
    style={{touchAction:select?"none":"pan-y"}}
    onPointerDown={e=>{
      if (!select || e.button!==0 || !e.isPrimary) return;
      const svg=e.currentTarget, local=svg.getScreenCTM()?.inverse();
      if (!local) return;
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(local);
      const i=Math.max(0,Math.min(8,Math.round(p.x/60+4)));
      select(i);
      svg.setPointerCapture(e.pointerId);
      drag.current={i,y:p.y,start:recipe.points[i].offset,id:e.pointerId};
    }}
    onPointerMove={e=>{
      const d=drag.current;
      if (!d || e.pointerId!==d.id || !move || recipe.points[d.i].pinned) return;
      const local=e.currentTarget.getScreenCTM()?.inverse();
      if (local) move(d.i,clamp(d.start+d.y-new DOMPoint(e.clientX,e.clientY).matrixTransform(local).y,"offset"));
    }}
    onLostPointerCapture={()=>{drag.current=null;}}>
    <rect x="-262" y="-140" width="524" height="280" fill="#172d29"/>
    {[.95,.68,.38].map((f,i)=><polygon key={i} points={ribbon(r=>r.half+r.bank+32+r.peak*f)}
      fill={["#29463a","#375940","#4b6b46"][i]}/>)}
    <polygon points={ribbon(r=>r.half+r.bank)} fill="#839062"/>
    <polygon points={ribbon(r=>r.half)} fill="#277e94" stroke="#6dbbc1" strokeWidth="2"/>
    {changed.map(i=><rect key={i} x={(i-4)*60} y="-140" width="60" height="280" fill="#fec163" opacity=".14"/>)}
    <polyline points={line(false)} stroke="#f0eee0" strokeWidth="6" fill="none" strokeLinejoin="round"/>
    <polyline points={line(true)} stroke="#ffc165" strokeWidth="9" fill="none" strokeLinejoin="round"/>
    {select && recipe.points.map((p,i)=><g key={i} transform={"translate("+(i-4)*60+","+-p.offset+")"}>
      <circle r={i===active ? 18 : 12} stroke="#132e33" strokeWidth="3" fill={i===active?"#ffc165":p.pinned?"#efad94":"#e5ffff"}/>
      <text y="5" fontWeight="700" fontSize="16" fill="#122f33" textAnchor="middle">{p.pinned?"×":i+1}</text>
    </g>)}
  </svg>;
}

export function RiverValleyTools({base,create,done,enter}:{
  enter:(id:string)=>void;
  base:WorldLayout;create:(layout:WorldLayout)=>void;done:()=>void;
}) {
  const [draft, setDraft] = useState(base);
  const [recipe,set] = useState(base.valley ?? valleyDefault);
  const [active,select] = useState(4);
  const [review,show] = useState<ReturnType<typeof reviewValley>|null>(null);
  const [error,fail] = useState("");
  const panel=useRef<HTMLDivElement>(null);
  const stats=useMemo(()=>valleyStats(valleyAlignment(recipe)),[recipe]);
  const p=recipe.points[active];
  const reset = () => { show(null); fail(""); useValleyPreview.setState({preview:null}); };
  // Discard stale controls before the new draft paints, retaining the selected bend.
  if (draft !== base) {
    setDraft(base);
    set(base.valley ?? valleyDefault);
    show(null);
    fail("");
  }
  useEffect(() => () => useValleyPreview.setState({preview:null}), [base]);
  useEffect(()=>{
    if (!review) return;
    const cancel=(e:Event)=>{e.preventDefault();reset();};
    window.addEventListener("avenlab:cancel-authoring",cancel);
    const button = panel.current?.querySelector<HTMLElement>('[aria-label="Back to bends"]');
    button?.focus({preventScroll:true});
    panel.current?.closest(".ww-panel-scroll")?.scrollTo?.(0,0);
    return ()=>window.removeEventListener("avenlab:cancel-authoring",cancel);
  },[review]);
  const adjust = (i:number,key:Field,value:number) => {
    if (recipe.points[i].pinned) return;
    fail("");
    set(r=>({...r,points:r.points.map((q,j)=>j===i ? {...q,[key]:clamp(value,key)} : q)}));
  };
  const preview = (fresh=false) => {
    try {
      const candidate=reviewValley(base,recipe,fresh);
      show(candidate); fail("");
      if (!candidate.fresh) {
        useLayoutStore.setState({selected:null,selectedSpawn:null,placing:null,view:"3d"});
        useValleyPreview.setState({preview:candidate});
      }
    } catch(e) { fail(e instanceof Error ? e.message : "Could not preview this bend."); }
  };
  const apply = () => {
    const s=useLayoutStore.getState();
    if (!review || s.doc!==review.base) { reset(); fail("Draft changed. Review the route again."); return; }
    if (review.fresh) {create(review.doc);return;}
    s.commit(review.doc);
    reset(); done();
  };
  return <LandscapePlacement base={base} name="River Valley" enter={enter} disabled={!!review} generate={()=>riverValley(recipe)}>
    <div ref={panel} className="rv-tools">
    <ValleyPlan recipe={recipe} active={active} select={review ? undefined : select}
      move={(i,n)=>adjust(i,"offset",n)} changed={review?.reaches}/>
    <div className="rv-stats"><span>{stats.length} m road</span><span>{stats.crossing ? stats.crossing+" m bridge" : "Bank road"}</span><span>{(stats.grade*100).toFixed(1)}% max</span></div>
    {review ? <>
      <div className="ww-card-grid">
        <WorldButton label="Back to bends" onPress={reset}>Adjust</WorldButton>
        <WorldButton onPress={apply}>{review.fresh?"Create River Valley":"Apply changes"}</WorldButton>
      </div>
      <p role="status" className="ww-note">{!review.fresh ? "Preview · "+review.changed+" pieces change. Undo restores the previous valley." :
        "Creates a separate local project. Your open draft stays saved."}</p>
      <div className="rv-stats"><span>{review.sectors} reaches</span><span>{review.roads} road sections</span><span>{review.water} water tiles</span></div>
      <p className="ww-note">{review.lanes} directed lanes checked. Gold marks the crossing.{!review.fresh && review.sectors>0 ? " Shaded sections show reshaped terrain." : ""}</p>
      {!review.fresh && <WorldButton onPress={()=>create(review.doc)}>Save as new project</WorldButton>}
    </> : <>
      <div className="ww-card-grid">
        <WorldButton onPress={()=>{set(varyValley(recipe));fail("");}}>Next valley</WorldButton>
        <WorldButton onPress={()=>preview()}>Review valley</WorldButton>
      </div>
      {error && <p role="alert">{error}</p>}
      {base.valley && error && <WorldButton onPress={()=>preview(true)}>Review in a fresh project</WorldButton>}
      <div className="rv-step">
        <WorldButton label="Previous bend" onPress={()=>select((active+8)%9)}>‹</WorldButton>
        <strong>Bend {active+1} / 9</strong>
        <WorldButton label="Next bend" onPress={()=>select((active+1)%9)}>›</WorldButton>
        <WorldButton selected={p.pinned} onPress={()=>set({...recipe,points:recipe.points.map((v,i)=>
          active===i ? {...v,pinned:!v.pinned} : v)})}>{p.pinned?"Unpin":"Pin"}</WorldButton>
      </div>
      <p className="ww-note">Drag a bend up or down. Pin it to keep its settings when you try another valley.</p>
      {fields.map(([key,label,step])=><div key={key} className="rv-adjust">
        <span>{label}</span>
        <WorldButton disabled={p.pinned||p[key]<=valleyLimits[key][0]} label={"Decrease "+label} onPress={()=>adjust(active,key,p[key]-step)}>−</WorldButton>
        <output>{p[key]} m</output>
        <WorldButton disabled={p.pinned||p[key]>=valleyLimits[key][1]} label={"Increase "+label} onPress={()=>adjust(active,key,p[key]+step)}>+</WorldButton>
      </div>)}
      <strong>Road crossing</strong>
      <div className="ww-card-grid">{modes.map(([value,name])=>
        <WorldButton key={value} selected={recipe.crossing===value} onPress={()=>{set({...recipe,crossing:value});fail("");}}>{name}</WorldButton>)}</div>
      <div className="ww-card-grid">
        <WorldButton onPress={()=>{set(base.valley ?? valleyDefault);fail("");}}>Reset preview</WorldButton>
        <WorldButton onPress={()=>preview()}>Review valley</WorldButton>
      </div>
    </>}
  </div></LandscapePlacement>;
}
