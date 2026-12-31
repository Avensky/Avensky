import { terrainPatch } from "../document/terrainGrid.ts";
import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { coastalTerrain } from "./coastalTerrain.ts";
import { colliderBox } from "./excavation.ts";
import { landSurvey } from "./landSurvey.ts";
import type { StreetGraph } from "./geoStreets.ts";

export type Relief = "Flat" | "Hills" | "Valley";

// Cut the roadway and its support grid at the same stations. Flatten each
// junction before introducing any grade, even on short or diagonal streets.
export function districtTerrain(graph:StreetGraph,relief:Relief,bay:boolean){
  const xs=graph.nodes.map(p=>p[0]).sort((a,b)=>a-b), zs=graph.nodes.map(p=>p[1]);
  const west=xs[0]-26,east=xs.at(-1)!+26,north=Math.min(...zs)-24,south=Math.max(...zs)+24;
  if(bay && (south-north>390 || east-west>550))throw Error("Use the bay setting with a San Diego district.");
  const changes:{start:number;end:number;grade:number}[]=[];
  const stations=[west];
  if(relief!=="Flat"){
    // A single wide block has no middle junction. Give its valley a
    // landing at the midpoint so the road descends and climbs back out.
    if(relief==="Valley" && new Set(xs).size===2 && xs.at(-1)!-xs[0]>=64){
      xs.splice(xs.indexOf(xs.at(-1)!),0,(xs[0]+xs.at(-1)!)/2);
    }
    for(let i=1;i<xs.length;i++){
      const start=xs[i-1]+10,end=xs[i]-10;
      if(end-start<12)continue;
      const grade=relief==="Valley" && (start+end)<0?-.045:.045;
      const ease=Math.min(7,(end-start)/4);
      for(const [a,b,k] of [[start,start+ease,.5],[start+ease,end-ease,1],[end-ease,end,.5]]){
        changes.push({start:a,end:b,grade:k*grade});
        stations.push(a);
      }
      stations.push(end);
    }
  }
  const height:(x:number,z:number)=>number=x=>changes.reduce((y,c)=>y+c.grade*Math.max(0,Math.min(x,c.end)-c.start),0);
  const drop=changes.length ? .35 : .14;
  const deck=(x:number,z:number)=>height(x,z)-drop;
  // Tile inside both the 512 m piece limit and 64-column terrain limit.
  stations.push(east);
  const cuts=[west];
  for(const x of stations.slice(1)){
    const a=cuts.at(-1)!,n=Math.ceil((x-a)/460);
    for(let i=1;i<=n;i++)cuts.push(a+(x-a)*i/n);
  }
  const ridgeRise=(i:number,z:number)=>Math.sin(Math.PI*i/9)*
    (.8+.2*Math.sin(z*.037+i)+.26*Math.cos(z*.026-i*.5))*(relief==="Hills"?53:34);
  const items:LayoutObject[]=[], strips=Math.ceil((south-north)/400);
  for(let j=0;j<strips;j++){
    const lo=north+(south-north)*j/strips,hi=north+(south-north)*(j+1)/strips;
    for(let k=0;k<cuts.length-1;){
      let end=k+1;
      while(end+1<cuts.length && cuts[end+1]-cuts[k]<500 && end-k<62)end++;
      const rows=[lo,hi].map(z=>cuts.slice(k,end+1).map((x):V3=>[x,deck(x,z),z]));
      items.push(terrainPatch("geo-ground-"+items.length,"District ground",rows,"#9b9a89","terrain-grid","firm"));
      k=end;
    }
    if(bay){
      const z=(lo+hi)/2;
      // Extend the greenbelt and coast beyond the last intersection so the
      // district has a skyline in each direction from the driver’s seat.
      for(const side of [-1,1]){
        const border=side>0?hi:lo;
        const rows=Array.from({length:9},(_,j)=>{
          const t=j/8,v=border+side*t*220;
          const line=cuts.map((x):V3=>[x,deck(x,v)+(relief==="Flat"?0:1)*t*(17+9*Math.sin(x*.037+side*t*5)+8*Math.cos(x*.063-t)),v]);
          const y=line.at(-1)![1];
          if(relief!=="Flat")for(let i=1;i<=9;i++)line.push([east+i*16,y+ridgeRise(i,v),v]);
          return line;
        });
        if(side<0)rows.reverse();
        // A waterfront region is wider than a single 512 m piece. Share
        // the boundary column so its adjoining park tiles have no seam.
        const yards:LayoutObject[]=[];
        for(let first=0;first<rows[0].length-1;){
          let last=first+1;
          while(last+1<rows[0].length && rows[0][last+1][0]-rows[0][first][0]<=512 && last-first<62)last++;
          const id="geo-garden-"+side+(first?"-"+first:"");
          yards.push(terrainPatch(id,"Coastal park",rows.map(row=>row.slice(first,last+1)),"#69824c","terrain-grid","grass"));
          first=last;
        }
        items.push(...yards);
        const floor=landSurvey(yards);
        for(let i=0;i<38;i++){
          const x=west+10+(east-west-20)*((i*23)%39)/39,v=border+side*(6+(i*37)%122);
          const tree=colliderBox("geo-park-tree-"+side+"-"+i,i%4===1?"street-tree":"scenic-pine",
            [x,floor(x,v)!-.26,v],[5+i%3,8+i%9,5+i%3],"#456943",i*31,false);
          tree.name="Coastal park tree";items.push(tree);
        }
        items.push(colliderBox("geo-bay-"+side,"coastal-water-visual",[west-111,-3.04,border+side*110],[222,.04,220],"#266677",0,false),
          colliderBox("geo-wall-"+side,"quay-wall",[west+.8,-56,border+side*110],[1.6,56,220],"#797a72"));
      }
      items.push(colliderBox("geo-water","coastal-water-visual",[west-111,-3.04,z],[222,.04,hi-lo],"#266677",0,false),
        colliderBox("geo-embankment","quay-wall",[west+1.5,-56,z],[3,56,hi-lo],"#797a72"),
        colliderBox("geo-walk","sidewalk",[west+7,-.4,z],[8,.4,hi-lo],"#d8c9ad"));
      const guard=colliderBox("geo-railing","quay-rail",[west+.36,0,z],[.2,1.08,hi-lo],"#2d4d52");
      const count=Math.ceil((hi-lo)/4);
      guard.parts=[];
      for(let p=0;p<=count;p++)guard.parts.push({shape:"box",position:[0,.5,p/count-.5],size:[.7,1,.46/(hi-lo)]});
      for(const y of [.44,.94])guard.parts.push({shape:"box",position:[0,y,0],size:[.55,.11,1]});
      items.push(guard);
      for(let i=0;i<12;i++){
        const t=colliderBox("geo-bay-tree-"+i,"street-tree",[west+12,deck(west+12,z),lo+(i+.5)*(hi-lo)/12],
          [5,7+i%4,5],"#557442",i*13,false);
        t.name="Bay walk tree";items.push(t);
      }
    }
    if(relief!=="Flat"){
      // Land outside the street grid is scenery. The street profile stays
      // playable when reducing the distance between districts.
      const rows=Array.from({length:19},(_,r)=>{
        const z=lo+(hi-lo)*r/18;
        return Array.from({length:10},(_,i):V3=>{
          return [east+i*16,deck(east,z)+ridgeRise(i,z),z];
        });
      });
      const hill=terrainPatch("geo-ridge-"+j,"Eastern ridgeline",rows,"#707c4d","terrain-grid","grass");
      items.push(hill);
      const at=landSurvey([hill]);
      for(let i=0;i<39;i++){
        const z=lo+(hi-lo)*((i*17%39)+.5)/39,x=east+13+(i*47%106);
        const pine=i%6!==0;
        const o=colliderBox("geo-ridge-prop-"+j+"-"+i,pine?"scenic-pine":"scenic-rock",[x,at(x,z)!-(pine ? .28 : 1.6),z],
          [6,pine?9+i%8:6,6],pine?"#3e633c":"#786e58",i*73,false);
        o.name=pine?"Hillside pine":"Outcrop";items.push(o);
      }
    }
  }
  if(bay)coastalTerrain(items);
  return {items,height,groundHeight:deck,stations:stations.slice(1,-1)};
}
