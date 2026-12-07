import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { colliderBox } from "./excavation.ts";

type Rect = { x0:number; x1:number; z0:number; z1:number };
type Corridor = { points: V3[]; width:number; elevated:boolean };
type ReliefOptions = {
  bounds:Rect; prefix:string; xCuts:number[]; zCuts:number[]; openings:Rect[];
  roads:Corridor[]; elevation:(x:number,z:number)=>number; water:(x:number,z:number)=>boolean;
};

// Breaks pin shore districts, excavations and lot boundaries to the collision grid.
export function reliefAxis(lo:number, hi:number, spacing:number, breaks:number[] = []) {
  const anchors = [...new Set([lo, ...breaks.filter(x => x>lo && x<hi), hi])].sort((a,b)=>a-b);
  const result = [lo];
  for(let i=1;i<anchors.length;i++){
    const a=anchors[i-1], b=anchors[i], n=Math.ceil((b-a)/spacing);
    for(let j=1;j<=n;j++) result.push(a+(b-a)*j/n);
  }
  return result;
}

function interval(a:number, b:number, lo:number, hi:number): [number,number] {
  if(a===b) return a>=lo && a<=hi ? [0,1] : [1,0];
  const t=(lo-a)/(b-a), u=(hi-a)/(b-a);
  return [Math.min(t,u),Math.max(t,u)];
}

// Clip against the full road corridor, including both shoulders. Lowering all four
// corners guarantees that neither collision triangle can rise through the paved cell.
function carve(xs:number[], zs:number[], rows:V3[][], roads:Corridor[]) {
  for(const road of roads) {
    if(road.elevated) continue;
    const r=road.width/2+.5;
    for(let s=1;s<road.points.length;s++){
      const a=road.points[s-1], b=road.points[s];
      for(let j=0;j<zs.length-1;j++){
        const [v,w]=interval(a[2],b[2],zs[j]-r,zs[j+1]+r);
        if(w<0 || v>1 || v>w) continue;
        for(let i=0;i<xs.length-1;i++){
          const [t,u]=interval(a[0],b[0],xs[i]-r,xs[i+1]+r);
          const start=Math.max(0,t,v), end=Math.min(1,u,w);
          if(start>end) continue;
          const cap=a[1]+Math.min((b[1]-a[1])*start,(b[1]-a[1])*end)-.28;
          for(const p of [rows[j][i],rows[j][i+1],rows[j+1][i],rows[j+1][i+1]]) p[1]=Math.min(p[1],cap);
        }
      }
    }
  }
}

function bands(axis:number[], forced:number[]) {
  const spans:[number,number][]=[];
  let start=0;
  for(let end=1;end<axis.length;end++){
    if(end===axis.length-1 || forced.some(v=>Math.abs(v-axis[end])<1e-6) ||
       axis[end+1]-axis[start]>500 || end-start>=62) {
      spans.push([start,end]); start=end;
    }
  }
  return spans;
}

export function regionalRelief(o:ReliefOptions) {
  const {bounds:b,openings}=o;
  const ex=openings.flatMap(c=>[c.x0,c.x1]), ez=openings.flatMap(c=>[c.z0,c.z1]);
  const xs=reliefAxis(b.x0,b.x1,124,[...o.xCuts,...ex]),zs=reliefAxis(b.z0,b.z1,109,[...o.zCuts,...ez]);
  const rows=zs.map(z=>xs.map(x=>[x,o.elevation(x,z),z] as V3));
  carve(xs,zs,rows,o.roads);
  const land:LayoutObject[]=[];
  for(const [j,k] of bands(zs,ez)) for(const [i,l] of bands(xs,ex)){
    const x=(xs[i]+xs[l])/2,z=(zs[j]+zs[k])/2;
    if(openings.some(c=>x>c.x0&&x<c.x1&&z>c.z0&&z<c.z1)) continue;
    let patch=rows.slice(j,k+1).map(row=>row.slice(i,l+1));
    // The offshore shelf has constant depth. Its four corners reproduce the
    // same collidable plane, saving triangles for shoreline and roadway cuts.
    const depth=patch[0][0][1];
    if(depth<0 && patch.every(row=>row.every(p=>p[1]===depth))) {
      patch=[[rows[j][i],rows[j][l]],[rows[k][i],rows[k][l]]];
    }
    land.push(terrainPatch(o.prefix+"-land-"+i+"-"+j,"Regional relief",patch,"#838466","terrain-grid","grass"));
  }
  // Merge like-sized water runs on consecutive rows, within the engine's 512 m part limit.
  const wx=reliefAxis(b.x0,b.x1,26), wz=reliefAxis(b.z0,b.z1,26), rects:Rect[]=[];
  let active=new Map<string,Rect>();
  for(let j=0;j<wz.length-1;j++){
    const next=new Map<string,Rect>();
    for(let i=0;i<wx.length-1;){
      const wet=(col:number)=>o.water((wx[col]+wx[col+1])/2,(wz[j]+wz[j+1])/2);
      if(!wet(i)){i++;continue;}
      const start=i++;
      while(i<wx.length-1 && wx[i+1]-wx[start]<=500 && wet(i)) i++;
      const key=start+"/"+i, prev=active.get(key);
      if(prev && wz[j+1]-prev.z0<=500){prev.z1=wz[j+1]; next.set(key,prev);}
      else {const rec={x0:wx[start],x1:wx[i],z0:wz[j],z1:wz[j+1]};rects.push(rec);next.set(key,rec);}
    }
    active=next;
  }
  const waters=rects.map((r,i)=>colliderBox(o.prefix+"-water-"+i,"coastal-water-visual",[(r.x0+r.x1)/2,-.12,(r.z0+r.z1)/2],[r.x1-r.x0,.12,r.z1-r.z0],"#256477",0,false));
  return {land,waters};
}
