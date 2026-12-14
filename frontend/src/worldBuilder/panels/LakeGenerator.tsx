import { useMemo, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { WorldLayout } from "../document/layoutDocument";
import { LandscapePlacement } from "./LandscapePlacement";
import { lakeAlignment, lakeDefault, type LakeRecipe } from "../generation/lakeAster";

export function LakePlan({ seed = lakeDefault.seed }: { seed?: number }) {
  const route = useMemo(() => lakeAlignment(seed), [seed]);
  const turn = route[32].center, next = route[33].center;
  const line = (tunnel: boolean) => route.flatMap((s,i) => {
    if (s.tunnel !== tunnel) return [];
    const [x,,z] = s.center, [u,,v] = route[(i+1)%route.length].center;
    return ["M"+x+" "+z+"L"+u+" "+v];
  }).join(" ");
  return <svg viewBox="-205 -166 410 332" width="100%" height="100%" role="img"
    aria-label="Lake Aster circuit, start, tunnel and overlook turnoff">
    <rect x="-205" y="-166" width="410" height="332" fill="#213727"/>
    <polygon points={route.map(s => [s.shore[0],s.shore[2]].join(",")).join(" ")} fill="#246477"/>
    <path d={line(false)} strokeWidth={7} stroke="#edf2e8" strokeLinecap="round"/>
    <path d={line(true)} strokeWidth={10} stroke="#fdbe57" strokeLinecap="round"/>
    <circle cx={(turn[0]+next[0])/2} cy={(turn[2]+next[2])/2} r="6" fill="#c2e9ff" stroke="#163748" strokeWidth="2"/>
    <circle cx={route[10].center[0]} cy={route[10].center[2]} r="9" fill="#60e3bb" stroke="#12291f" strokeWidth="3"/>
  </svg>;
}

export function LakeGenerator({ create,base,enter }: { base: WorldLayout; enter:(id:string)=>void; create: (recipe: LakeRecipe) => void }) {
  const [value,setValue] = useState(String(lakeDefault.seed));
  const [relief,setRelief] = useState(lakeDefault.relief);
  const [forest,setForest] = useState(lakeDefault.forest);
  const seed = Number(value), valid = /^\d{1,10}$/.test(value) && seed <= 0xffffffff;
  const route = useMemo(() => valid ? lakeAlignment(seed) : [], [valid,seed]);
  const length = (covered: boolean) => Math.round(route.reduce((sum,s,i) => {
    const next = route[(i+1)%route.length].center;
    return sum + (covered && !s.tunnel ? 0 : Math.hypot(...next.map((v,j) => v-s.center[j])));
  },0));
  return <LandscapePlacement base={base} enter={enter} name="Lake Aster" disabled={!valid} recipe={{kind:"lake",settings:{seed,relief,forest}}}>
    <div style={{height:"clamp(100px,24vh,205px)"}}>{valid && <LakePlan seed={seed}/>}</div>
    <p className="ww-note">{valid ? length(false)+" m circuit · "+length(true)+" m tunnel in gold · blue marks the overlook turnoff" : "Enter a whole number from 0 to 4294967295."}</p>
    <p className="ww-note">In Free Drive, choose Lake Aster Overlook in GPS Places to reach the pond garden.</p>
    <label className="ww-field"><span>Map seed</span><input inputMode="numeric" maxLength={10}
      value={value} onChange={e => setValue(e.target.value)}/></label>
    <WorldButton onPress={() => setValue(String(valid ? (seed+1) >>> 0 : lakeDefault.seed))}>Next seed</WorldButton>
    <h3>Hillside</h3>
    <div className="ww-card-grid">
      <WorldButton selected={relief==="hills"} onPress={() => setRelief("hills")}>Rolling hills</WorldButton>
      <WorldButton selected={relief==="peaks"} onPress={() => setRelief("peaks")}>High peaks</WorldButton>
    </div>
    <h3>Pines</h3>
    <div className="ww-card-grid">
      <WorldButton selected={forest==="sparse"} onPress={() => setForest("sparse")}>Sparse</WorldButton>
      <WorldButton selected={forest==="dense"} onPress={() => setForest("dense")}>Dense</WorldButton>
    </div>
    <p className="ww-note">Create a separate local project. Your current draft stays saved.</p>
    <WorldButton disabled={!valid} onPress={() => create({seed,relief,forest})}>Create Lake Aster</WorldButton>
  </LandscapePlacement>;
}
