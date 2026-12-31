import { saturnLanes, saturnQueue, saturnSouth, saturnThroat, type SaturnApproach } from "../worldBuilder/roads/saturnApproach.ts";
import { roadArrow, samplePalm, type avenueBrush } from "./palmAvenue.ts";
import { elevation } from "./palmNorthGarden.ts";

type Brush=ReturnType<typeof avenueBrush>;
type Row=number[];
type Section=(z:number)=>{x:number;half:number;height:(x:number)=>number};

// Reuse the same queue on the Palm apron and the streamed Saturn blocks.
// Travel station increases toward the junction on both approaches. Each
// panel ends exactly at its road owner boundary, even across a dash.
function panel(g:Brush,a:number,b:number,section:Section,q:SaturnApproach) {
  const {dir,full}=q;
  const band=(color:number,from:number,to:number,i:number,j=i,width=.135)=>{
    const ends=(s:number)=>{
      const z=s*dir,{x,half,height}=section(z),{lines}=saturnLanes(z,half,q);
      const point=(p:number)=>[p,height(p)+.046,z];
      return [point(x+dir*(lines[i]-width/2)),point(x+dir*(lines[j]+width/2))];
    };
    const [l,r]=ends(from),[u,v]=ends(to);
    g.quad(color,l,u,v,r);
  };
  // Paired yellow edges enclose a flush painted separator. No collision
  // strip or island across the stop line or either crosswalk.
  band(10,a,b,4,5,-.16);
  for(const i of [4,5])band(4,a,b,i);
  for(const i of [0,7])band(3,a,b,i,i,.12);
  for(const i of [1,2,3,6]) {
    if(i===1 || i===3) {
      const z=a*dir,{half}=section(z),{lines}=saturnLanes(z,half,q);
      if(Math.min(lines[1]-lines[0],lines[4]-lines[3])<.18) continue;
    }
    if(a>=dir*full && i<4) {
      band(3,a,b,i);
      continue;
    }
    for(let s=Math.floor(a/10)*10;s<b;s+=10) {
      const from=Math.max(a,s),to=Math.min(b,s+3.35);
      if(to>from)band(3,from,to,i);
    }
  }
}

export function saturnPanel(g:Brush,a:Row,b:Row,q:SaturnApproach) {
  const start=q.dir*a[0],end=q.dir*b[0];
  panel(g,Math.min(start,end),Math.max(start,end),z=>{
    const [,x,y,half,fall]=samplePalm([a,b],z);
    return {x,half,height:u=>y-Math.abs(x-u)*fall};
  },q);
}

export function saturnArm(g:Brush,deck:Row[][],x:number,side:number) {
  const q=side<0?saturnQueue:saturnSouth;
  const {stop,lip,dir}=q;
  const section:Section=z=>({x,half:saturnThroat(z,q),height:u=>elevation(deck,u,z)});
  // Project the stop stripe and arrows onto the actual changing grade.
  // Leave both receiving lanes and the entire crossing free of stop paint.
  for(let a=lip*dir;a<stop*dir;a+=2) panel(g,a,Math.min(stop*dir,a+2),section,q);
  const at=(s:number,i:number,edge:boolean,d=0)=>{
    const z=stop+s*dir,{half,height}=section(z);
    const lanes=saturnLanes(z,half,q);
    const u=x+dir*((edge?lanes.lines:lanes.centers)[i]+d);
    return [u,height(u)+.052,z];
  };
  g.quad(3,at(0,0,true),at(.38,0,true),at(.38,4,true),at(0,4,true));
  for(const [i,turn] of q.movements.entries()) {
    roadArrow(g,(s,d)=>at(-8+s,i,false,-.82*d),turn==="right"?1:turn==="through"?0:-1);
  }
}
