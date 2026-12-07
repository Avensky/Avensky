import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";

type Alignment = {id:string; name:string; points:V3[]; stations:number[]; width:number; elevated:boolean};
export type InterchangeRoad = { id:string; name:string; points:V3[]; width:number; elevated:boolean; clearWidth:number };

const span = (a:V3,b:V3) => Math.hypot(b[0]-a[0],b[2]-a[2]);
const widthOf = (clear:number) => clear/Math.cos(Math.PI/6)+2;
const smooth = (t:number) => t*t*(3-2*t);

function road(id:string,name:string,points:V3[],clearWidth:number):InterchangeRoad {
  return {id,name,points,clearWidth,width:widthOf(clearWidth),elevated:false};
}
function closestStation(stations:number[],at:number) {
  return stations.reduce((best,n,i)=>Math.abs(n-at)<Math.abs(stations[best]-at)?i:best,0);
}

/** A compact diamond between a two-way arterial and a through freeway. The
 * four right-hand slip lanes share the arterial's two physical signal nodes.
 * The terminal chords follow the actual freeway on one end and are level at
 * the stop line on the other. Distances and rise are in game metres. */
export function freewayDiamond(main:Alignment, crossing:number, prefix:string, label:string,
  westSocket:V3, eastSocket:V3, groundY:number) {
  const center=main.points[crossing], at=main.stations[crossing];
  const z=eastSocket[2], y=groundY;
  const gates:V3[]=[[Math.round(center[0]-39.4),y,z],[Math.round(center[0]+39.6),y,z]];
  const local=road(prefix+"-parkway",label+" Parkway",[
    westSocket,[(westSocket[0]+gates[0][0])/2,y,z],gates[0],[center[0],y,z],gates[1],eastSocket
  ],20*Math.cos(Math.PI/6));
  const top=y+7.6;
  for(let i=1;i<main.points.length-1;i++){
    const run=Math.abs(main.stations[i]-at);
    main.points[i][1]=Math.max(main.points[i][1],top-.065*Math.max(0,run-32));
  }
  const ramps:InterchangeRoad[]=[];
  for (const northbound of [true,false]) for (const exiting of [true,false]) {
    const dir=northbound?1:-1, toward=exiting?dir:-dir;
    const index=closestStation(main.stations,at-toward*(toward<0?150:142));
    const p=main.points[index], other=main.points[index+toward], length=span(p,other);
    const dx=(other[0]-p[0])/length, dz=(other[2]-p[2])/length;
    const offset=exiting?5.45:-5.45;
    const a:V3=[p[0]-dz*offset,p[1],p[2]+dx*offset];
    const gate=gates[northbound?1:0];
    const b:V3=[a[0]+dx*33,a[1],a[2]+dz*33];
    const c:V3=[gate[0],y,gate[2]+Math.sign(a[2]-gate[2])*29];
    const points:V3[]=Array.from({length:17},(_,i)=>{
      const t=i/16,s=1-t;
      const away=(northbound?1:-1)*17*Math.sin(Math.PI*t)**2;
      return [s*s*s*a[0]+3*s*s*t*b[0]+3*s*t*t*c[0]+t*t*t*gate[0]+away,y,
        s*s*s*a[2]+3*s*s*t*b[2]+3*s*t*t*c[2]+t*t*t*gate[2]];
    });
    const lengths=[0];
    for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+span(points[i-1],points[i]));
    // A diverging deck must inherit the through-road grade across the whole
    // shared paved shoulder. Release its independent grade after the gore.
    let shared=0;
    for(let i=0;i<points.length;i++){
      const q=points[i];
      let distance=Infinity,height=0;
      for(let j=1;j<main.points.length;j++){
        const u=main.points[j-1],v=main.points[j],x=v[0]-u[0],z=v[2]-u[2];
        const t=Math.max(0,Math.min(1,((q[0]-u[0])*x+(q[2]-u[2])*z)/(x*x+z*z)));
        const d=Math.hypot(q[0]-u[0]-x*t,q[2]-u[2]-z*t);
        if(d<distance){distance=d;height=u[1]+(v[1]-u[1])*t;}
      }
      if(distance>main.width/2+6)break;
      q[1]=height;
      shared=i;
    }
    const start=points[shared][1], remaining=lengths.at(-1)!-13-lengths[shared];
    const slope=shared?(start-points[shared-1][1])/(lengths[shared]-lengths[shared-1]):0;
    for(let i=shared+1;i<points.length;i++){
      const t=Math.min(1,(lengths[i]-lengths[shared])/remaining);
      points[i][1]=start+(y-start)*smooth(t)+slope*remaining*t*(1-t)**2;
    }
    if(!exiting)points.reverse();
    const side=northbound?"nb":"sb", action=exiting?"off":"on";
    ramps.push(road(prefix+"-"+side+"-"+action,label+" · "+(northbound?"northbound ":"southbound ")+(exiting?"exit":"entrance"),points,4.4));
  }

  const supports:LayoutObject[]=[];
  const before=main.points[crossing-1], after=main.points[crossing+1];
  const dx=(after[0]-before[0])/span(before,after), dz=(after[2]-before[2])/span(before,after);
  for (const along of [-23,23]) {
    const x=center[0]+along*dx, pz=center[2]+along*dz;
    const depth=top-.53-y+1.7;
    const pier=colliderBox(prefix+"-pier-"+(along<0?"south":"north"),"viaduct-pier",
      [x,y-1.7,pz],[main.width-.9,depth,2],"#aaa99f",Math.atan2(dx,dz)*180/Math.PI);
    pier.name=label+" viaduct · reinforced concrete bent";
    pier.parts[0].size=[1,.85/depth,1];
    pier.parts[0].position=[0,1-.425/depth,0];
    for(const side of [-1,1])pier.parts.push({shape:"box",position:[side*.30,.48,0],
      size:[.106,.96,.84],color:"#a6a498",solid:true});
    supports.push(pier);
  }
  return {crossStreet:local,ramps,supports,signalMouths:gates,center:[center[0],y,z] as V3,chainage:at,top};
}

export const freewayRampId = (id:string) => /^(.+)-(nb|sb)-(on|off)-road-(\d+)$/.exec(id);
