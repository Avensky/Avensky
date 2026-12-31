import { avenueBrush, roadArrow, samplePalm } from "./palmAvenue.ts";
import { centerUse, terminalCrossing, turnsAt, type CenterLane } from "../worldBuilder/roads/centerTurnLane.ts";
import { streetStandards } from "../worldBuilder/roads/streetSection.ts";
import type { fitStreetSide } from "../worldBuilder/roads/sideStreetFit.ts";

type Row=number[];
type Brush=ReturnType<typeof avenueBrush>;
type Fit=(row:Row,d:number)=>ReturnType<typeof fitStreetSide>;
type Stripe=(g:Brush,layer:number,a:Row,b:Row,left:number,right:number,width:number,height?:number)=>void;

// Split markings at the exact control lines, independently of the spacing
// of the native grade panels. A painted center lane is never a raised bed.
export function centerPaint(lane:CenterLane,rows:Row[],fit:Fit,stripe:Stripe) {
  const {stop,from,to}=terminalCrossing(lane);
  const pockets=lane.sites.map(site=>({...turnsAt(site),signal:site.signal}));
  const arrows=pockets.flatMap(({west,east,from,to})=>[
    {x:west-(west-from)*.73,d:1},{x:east+(to-east)*.72,d:-1},
  ]);
  arrows.push({x:stop-lane.terminalStorage+5,d:1});
  const breaks=[stop,stop-lane.terminalStorage,stop-lane.terminalStorage-13,
    ...pockets.flatMap(({west,east,from,to})=>[from-13,from,west,east,to,to+13])];
  const section=(s:number)=>samplePalm(rows,s);
  function panel(g:Brush,a:Row,b:Row) {
    const lo=a[0],hi=b[0];
    const marks=[lo,...breaks.filter(s=>lo<s && s<hi),hi].sort((a,b)=>a-b);
    for(let i=1;i<marks.length;i++){
      const start=marks[i-1],end=marks[i],mid=(start+end)/2;
      const use=centerUse(lane,mid);
      if(use==="crossing")continue;
      const pocket=use==="westbound"?-1:use==="eastbound"?1:0;
      const at=(s:number)=>samplePalm([a,b],s);
      for(const d of [-1,1]) {
        type Offset=(profile:ReturnType<typeof fitStreetSide>)=>number;
        const mark=(layer:number,offset:Offset,width:number,period=0,length=0)=>{
          const paint=(s:number,t:number)=>{
            const p=at(s),q=at(t);
            stripe(g,layer,p,q,d*offset(fit(p,d)),d*offset(fit(q,d)),width);
          };
          if(!period)paint(start,end);
          else for(let s=Math.floor(start/period)*period;s<end;s+=period)
            if(s+length>start)paint(Math.max(start,s),Math.min(end,s+length));
        };
        const mix=pockets.some(({west,east})=>d<0?mid>=east && mid<east+18:mid<=west && mid>west-18);
        mark(3,f=>f.outside,.11);
        mark(3,f=>f.travel,.135,mix?3:0,1.35);
        mark(3,f=>f.split,.14,10,3.35);
        if(pocket===d) {
          mark(3,f=>f.yellow,.16);
        } else {
          // Open the entering side of a bay for a lane change. Keep
          // the opposing yellow boundary intact through this transition.
          const entry=pockets.some(({from,to})=>d<0?mid>to && mid<to+13:mid<from && mid>from-13)
            || (d>0 && mid<stop-lane.terminalStorage && mid>stop-lane.terminalStorage-13);
          if(entry)continue;
          mark(4,f=>f.yellow,.122);
          mark(4,f=>f.yellow-Math.min(.255,f.yellow*.55),.105,pocket?0:12,4);
        }
      }
    }
    for(const {x,d} of arrows)if(lo<=x && x<hi)
      roadArrow(g,(s,u)=>{
        const [v,c,h,,fall]=section(x+d*s);
        return [v,h+.053-Math.abs(u)*fall,c+d*u];
      });
  }

  function crossing(g:Brush,bar:number,d:number,terminal=false) {
    // Cover exactly the three approaching vehicle lanes. Keep the two
    // receiving lanes and the bicycle stripe out of the vehicle stop bar.
    const w=lane.width,center=d*w;
    stripe(g,3,section(bar),section(bar-d*.42),center,center,3*w,.054);
    const half=section(bar)[3];
    if(terminal) {
      // Fit equal white bars and gaps from curb to curb. Both ends sit
      // beyond the stop line where all longitudinal paint has finished.
      const a=section(from),b=section(to);
      const bars=Math.round(2*half/1.12+.5),width=2*half/(2*bars-1);
      for(let i=0;i<bars;i++) {
        const offset=-half+(2*i+.5)*width;
        stripe(g,3,a,b,offset,offset,width,.057);
      }
      return;
    }
    for(let k=-half+.7;k<half-.3;k+=1.56)
      stripe(g,4,section(bar+d),section(bar+4*d),k,k,.78,.057);
  }

  function junction(g:Brush,index:number) {
    const {west,east,signal}=pockets[index];
    if(signal) {
      crossing(g,west,1);
      crossing(g,east,-1);
    }
    // Short conflict marks follow the existing bike lane across each
    // mouth. Leave the yellow pedestrian crossings clear.
    for(const d of [-1,1]) {
      const first=west+(signal?5:0),last=east-(signal?5:0);
      for(let s=first;s<last;s+=3.4) {
        const p=section(s),q=section(Math.min(s+1.6,last));
        stripe(g,18,p,q,d*fit(p,d).cycle,d*fit(q,d).cycle,streetStandards.bike-.16,.043);
      }
    }
  }
  return {panel,junction,terminal:(g:Brush)=>crossing(g,stop,1,true)};
}
