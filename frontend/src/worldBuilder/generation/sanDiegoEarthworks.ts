import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { landSurvey } from "./landSurvey.ts";
import { railEdge } from "./linkCurves.ts";
import type { SanDiegoRoadPath } from "./miniSanDiegoRoads.ts";

type Station = {inside:V3; toe:V3; fill:number};
const extend = (a:V3,b:V3):V3 => [2*a[0]-b[0],a[1],2*a[2]-b[2]];

// A road cut can span much more than the carriageway on a coarse regional
// grid. Fit a soil slope on each exposed shoulder, ending in the actual
// collision mesh. Bridge decks retain their clearance over land and water.
export function sanDiegoEarthworks(paths:SanDiegoRoadPath[], land:LayoutObject[]) {
  const terrain = landSurvey(land);
  const result:LayoutObject[]=[];
  for(const path of paths) {
    if(path.elevated || path.id.startsWith("sd-city-") || path.id==="sd-terminal") continue;
    const points=path.points;
    const extended=[extend(points[0],points[1]),...points,extend(points.at(-1)!,points.at(-2)!)];
    for(const side of [-1,1]) {
      const profile:Station[]=points.map((p,i)=>{
        const inside=railEdge(extended,i+1,side,path.width-1.5);
        inside[1]-=.56;
        const base=terrain(inside[0],inside[2]) ?? inside[1];
        // Diverging roads can share one cut beyond a junction. Lower the
        // whole shoulder row below both approaches, including the outer toe.
        for(const other of paths) {
          if(other===path || other.elevated) continue;
          for(let j=1;j<other.points.length;j++) {
            const a=other.points[j-1],b=other.points[j],dx=b[0]-a[0],dz=b[2]-a[2];
            const t=Math.max(0,Math.min(1,((inside[0]-a[0])*dx+(inside[2]-a[2])*dz)/(dx*dx+dz*dz)));
            if(Math.hypot(inside[0]-a[0]-dx*t,inside[2]-a[2]-dz*t)<other.width/2+23)
              inside[1]=Math.min(inside[1],a[1]+(b[1]-a[1])*t-.82);
          }
        }
        const fill=Math.max(0,inside[1]-base);
        const width=Math.min(19,Math.max(3.5,fill*1.3));
        const toe=railEdge(extended,i+1,side,path.width+width*2);
        toe[1]=Math.min(inside[1]-.12,terrain(toe[0],toe[2])??base)-.2;
        return {inside,toe,fill};
      });
      let section=0;
      for(let start=0;start<profile.length-1;) {
        if(Math.max(profile[start].fill,profile[start+1].fill)<.72){start++;continue;}
        let end=start+1;
        while(end<profile.length-1 && Math.max(profile[end].fill,profile[end+1].fill)>=.72) end++;
        const rows:V3[][]=[];
        const row=(i:number)=>side===1?[profile[i].toe,profile[i].inside]:[profile[i].inside,profile[i].toe];
        rows.push(row(start));
        function add(a:number,b:number) {
          const p=profile[a].inside,q=profile[b].inside,dx=q[0]-p[0],dz=q[2]-p[2];
          const span=dx*dx+dz*dz;
          let largest=1,cut=-1;
          // Keep the top seam under the pavement. The foot can simplify more
          // aggressively because it disappears into the neighboring hillside.
          for(let j=a+1;j<b;j++){
            const r=profile[j].inside,s=profile[j].toe;
            const t=Math.min(1,Math.max(0,((r[0]-p[0])*dx+(r[2]-p[2])*dz)/span));
            const base=profile[a].toe,tip=profile[b].toe;
            const score=Math.max(Math.hypot(r[0]-p[0]-dx*t,r[2]-p[2]-dz*t)/1.9,
              Math.abs(r[1]-p[1]-(q[1]-p[1])*t)/.37,
              Math.abs(s[1]-base[1]-(tip[1]-base[1])*t)/2);
            if(score>largest){largest=score;cut=j;}
          }
          if(cut<0)rows.push(row(b)); else {add(a,cut);add(cut,b);}
        }
        add(start,end);
        // Retain local bounds so streaming can remove a distant bank.
        let first=0;
        for(let last=1;last<rows.length;last++){
          if(last<rows.length-1 && Math.hypot(rows[last+1][0][0]-rows[first][0][0],rows[last+1][0][2]-rows[first][0][2])<410 && last-first<55)continue;
          result.push(terrainPatch(path.id+"-bank-"+side+"-"+section++,"Graded road shoulder",rows.slice(first,last+1),"#89856a","terrain-grid","grass"));
          first=last;
        }
        start=end;
      }
    }
  }
  return result;
}
