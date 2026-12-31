import { useState } from "react";
import west from "../../../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import { samplePalm } from "../../world/palmAvenue.ts";
import { forkApproach, palmFork } from "../../worldBuilder/roads/palmFork.ts";
import { palmNinth } from "../../worldBuilder/roads/streetSection.ts";
import { strandStops } from "../../worldBuilder/roads/strandJunctions.ts";

const arrows:Record<string,string>={
  T:"M12 21V3m-5 5 5-5 5 5", L:"M12 21v-6q0-5-5-5H3m4-4-4 4 4 4",
  R:"M12 21v-6q0-5 5-5h4m-4-4 4 4-4 4", M:"M17 21v-5L6 5m0 7V5h7",
};
const names:Record<string,string>={L:"left",T:"through",R:"right",M:"merge left",B:"bus stop"};
function Arrow({move}:{move:string}) {
  return move==="B" ? <text x="12" y="15" fill="currentColor" textAnchor="middle" fontSize="9">BUS</text> :
    <path d={move.split("").map(c=>arrows[c]).join(" ")} fill="none" stroke="currentColor"
      strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>;
}

// Westbound, the median is on the driver's left. Keep the curb stop visible
// without counting it as a motor lane. The access slip leaves before the bar.
function palmRow(x:number,label:string) {
  const {lanes,curb}=forkApproach(samplePalm(west.sections,x));
  const moves=[...lanes].reverse().map(l=>l.move==="beach"?"L":"T");
  const side=curb && ({merge:"M",stop:"B",right:"R"} as const)[curb.move];
  return {label,lanes:side?[...moves,side]:moves,provisional:false};
}
const fork=[
  palmRow(palmNinth.crossing,"9th St"),
  palmRow((palmNinth.merge+palmNinth.shift)/2,"Bus bay"),
  palmRow(palmFork.right.arrow,"Delaware"),
];
type Stop=typeof strandStops[number];
function junction(id:Stop["junction"],title:string,note:string) {
  const stops=strandStops.filter(s=>s.junction===id);
  const rows=stops.map(s=>({...s,label:(s.road==="75"?"SR 75":s.road==="access"?"Access":s.road)+" "+s.dir}));
  return {title,note,rows,stops};
}
const sites=[
  {title:"Palm westbound",rows:fork,stops:[],note:"Old Palm left · SR 75 ahead · Delaware right"},
  junction("Palm7th","Old Palm at 7th","Eastbound traffic turns onto 7th."),
  junction("7th","SR 75 at 7th","The eastbound right leads to Old Palm."),
  junction("Rainbow","SR 75 at Rainbow","Bike lane before the northbound right."),
];

function StopPlan({stops,active}:{stops:Stop[],active:number}) {
  // These strips use the same skew, lane edges and gaps as the road paint.
  const extent=(axis:number)=>stops.flatMap(s=>[s.left[axis],s.right[axis]]);
  const middle=(axis:number)=>(Math.min(...extent(axis))+Math.max(...extent(axis)))/2;
  const x=middle(0),z=middle(2), id=stops[0].junction;
  const w=id==="7th"?33:29, h=id==="7th"?42:31;
  return <svg viewBox={`${x-w} ${z-h} ${2*w} ${2*h}`} aria-hidden="true">
    {stops.map(({right,heading:[u,v],dir})=>{
      if(dir!=="NB" && dir!=="EB")return null;
      const opposite=stops.find(s=>s.dir===(dir==="NB"?"SB":"WB"));
      if(!opposite)return null;
      const edge=([x,,z]:number[],d:number)=>[x+d*u,z+d*v];
      const points=[edge(right,-80),edge(right,80),edge(opposite.right,80),edge(opposite.right,-80)];
      return <polygon key={dir} fill="#223d4b" points={points.join(" ")}/>;
    })}
    {stops.map(({left:l,right:r,heading:[u,v],centers,lanes,dir,markings:{surface,cuts}},i)=>{
      const point=(s:number,d:number)=>{const [a,,b]=surface(s,d);return [a,b];};
      return <g key={dir} className={i===active?"is-current":""}>
        <path d={`M${l[0]} ${l[2]}L${r[0]} ${r[2]}`} stroke="currentColor" strokeWidth=".45"/>
        {centers.map(([a,,b],j)=>{
          const [lo,hi]=cuts[j];
          return <g key={j}>
            <polygon points={[point(-14,lo),point(-14,hi),point(0,hi),point(0,lo)].join(" ")}
              fill="currentColor" opacity={i===active?".26":".1"}/>
            {j>0&&<path d={`M${point(-14,lo)}L${point(0,lo)}`} stroke="currentColor" strokeWidth=".18" strokeDasharray="1.2 .8"/>}
            <g transform={`translate(${a-u*4} ${b-v*4}) rotate(${Math.atan2(v,u)*180/Math.PI+90}) scale(.15) translate(-12 -12)`}>
              <Arrow move={lanes[j]}/>
            </g>
          </g>;
        })}
        <text x={(l[0]+r[0])/2-u*10} y={(l[2]+r[2])/2-v*10+1} textAnchor="middle" fontSize="3" stroke="#18303e" strokeWidth=".9" paintOrder="stroke" fill="currentColor">{dir}</text>
      </g>;
    })}
  </svg>;
}

function ForkPlan({active}:{active:number}) {
  return <svg viewBox="0 0 240 210" aria-hidden="true">
    {fork.map(({lanes,label},i)=>{
      const width=lanes.length*34;
      return <g key={label} transform={`translate(120 ${(2-i)*70})`} className={i===active?"is-current":""}>
        <text y="14" fontSize="11" textAnchor="middle" fill="currentColor">{label}</text>
        <rect x={-width/2} y="20" width={width} height="42" rx="5" fill="currentColor" opacity=".13"/>
        {lanes.map((move,j)=><g key={j} transform={`translate(${-width/2+j*34+5} 28)`}>
          {j>0&&<path d="M-5 -6v38" stroke="currentColor" strokeDasharray="5 4" opacity=".6"/>}
          <Arrow move={move}/>
        </g>)}
      </g>;
    })}
  </svg>;
}

export default function StrandLanes({rainbow}:{rainbow:boolean}) {
  const [index,choose]=useState(rainbow?sites.length-1:0);
  const [active,focus]=useState(0);
  const {title,rows,stops,note}=sites[index];
  function visit(n:number){ choose(n);focus(0); }
  return <>
    <div className="strand-plot strand-diagram">
      <small>{stops.length?"North up":"West up"} · Schematic</small>
      {stops.length?<StopPlan stops={stops} active={active}/>:<ForkPlan active={active}/>}
    </div>
    <section aria-label="Lane inspection" className="strand-lanes">
      <div className="strand-meter"><small>Driver’s left to right</small><small>{index+1} / {sites.length}</small></div>
      <h2 aria-live="polite">{title}</h2>
      {rows.map(({lanes,label,provisional},i)=>{
        const count=lanes.filter(l=>l!=="B").length;
        const moves=lanes.map(l=>l.split("").map(c=>names[c]).join(" or ")).join(", ");
        return <button key={label} aria-pressed={active===i} onClick={()=>focus(i)}
          aria-label={`${label}, ${count} ${count===1?"lane":"lanes"}${provisional?", estimated":""}, ${moves}`}>
          <span>{label}</span>
          <span aria-hidden="true">{lanes.map((move,j)=><svg key={j} viewBox="0 0 24 24"><Arrow move={move}/></svg>)}</span>
          <span>{provisional&&<small>Est.</small>} {count}</span>
        </button>;
      })}
      <p>{note}</p>
      <nav aria-label="Junctions">
        <button disabled={!index} aria-label="Previous junction" onClick={()=>visit(index-1)}>‹</button>
        <button onClick={()=>visit((index+1)%sites.length)}>{index===sites.length-1?"Back to 9th":"Next · "+sites[index+1].title}</button>
        <button disabled={index===sites.length-1} aria-label="Next junction" onClick={()=>visit(index+1)}>›</button>
      </nav>
    </section>
  </>;
}
