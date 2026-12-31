import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { airfieldScenery } from "./airfieldScenery.ts";
import { alpineLandscape } from "./alpineCircuit.ts";
import { building, downtownLots } from "./downtownBlocks.ts";
import { excavationRun } from "./excavationProfile.ts";
import { colliderBox } from "./excavation.ts";
import { landSurvey } from "./landSurvey.ts";
import { airportZ, ridgeX, ridgeZ } from "./regionalDrive.ts";

export type Area="city"|"port"|"ridge"|"sound"|"coast"|"block";
const bounds:Record<Exclude<Area,"block">,number[]>={sound:[-496,-361,256,147],coast:[274,-358,274,156],city:[0,80,372,316],port:[0,airportZ,376,252],ridge:[ridgeX-120,ridgeZ+131,310,570]};

// Measure from the nearest edge so long districts do not pop out at their ends.
// A wider exit band keeps a driver turning at the boundary from reloading art.
export function detailInRange(area:Area,x:number,z:number,active:boolean,block?:V3) {
  const [cx,cz,w,d]=area==="block"?[block![0],block![2],100,60]:bounds[area];
  const range=area==="block"?200:235;
  return Math.hypot(Math.max(0,Math.abs(x-cx)-w),Math.max(0,Math.abs(z-cz)-d))<range+(active?100:0);
}

export function districtDetail(area:Exclude<Area,"block">,objects:LayoutObject[]) {
  if(area==="sound"){
    const bank=objects.find(o=>o.id==="regional-land-sound");
    if(!bank?.terrain)return [];
    const ground=landSurvey([bank]), a=bank.yaw*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
    const trees:LayoutObject[]=[];
    // Sample the sloping interior only. The level viaduct strip stays open.
    let seed=41;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    for(let i=0;i<420;i++){
      const u=((i%28+.2+.6*random())/28-.5)*bank.size[0];
      const v=((Math.floor(i/28)+.2+.6*random())/15-.5)*bank.size[2];
      const x=bank.position[0]+u*c+v*s, z=bank.position[2]-u*s+v*c;
      const y=ground(x,z), h=8+10*random(), w=h*(.35+.1*random());
      if(y===undefined || y<bank.position[1]+1 || Math.sin(u/21)+Math.cos(v/30)<-.9)continue;
      trees.push(colliderBox("sound-pine-"+i,"scenic-pine",[x,y-.28,z],[w,h,w],
        ["#224d39","#355934","#43673c"][i%3],i*137%360,false));
    }
    return trees;
  }
  if(area==="coast"){
    // Anchor small stands to the actual shoulders so edits to the crest
    // and waterline move the detail with the soil. Keep both tracks clear.
    const banks=objects.filter(o=>o.terrain && ["coast-bluff","coast-tide","coast-spit","coast-basin"].includes(o.id));
    const paths=landSurvey(objects.filter(o=>o.terrain?.trail));
    const items:LayoutObject[]=[];
    for(const o of banks) {
      const {points,columns}=o.terrain!;
      const a=o.yaw*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
      for(let i=1;i<points.length/columns-1;i++){
        const bluff=o.id==="coast-bluff";
        if(i<4 || (i*7)%11 < (bluff?3:6)) continue;
        const col=columns===3?1:2+i%3;
        const [u,y,v]=points[i*columns+col].map((n,k)=>n*o.size[k]);
        const x=o.position[0]+u*c+v*s,z=o.position[2]-u*s+v*c;
        const tree=bluff && i%3!==0;
        const h=tree?7+i%6:1.5+1.14*(i%4),w=tree?h*.42:h*1.3;
        if(paths(x,z)!==undefined || (bluff && Math.hypot(u-points[i*columns][0]*o.size[0],v-points[i*columns][2]*o.size[2])<w+2))continue;
        items.push(colliderBox(o.id+"-prop-"+i,tree?"scenic-pine":"scenic-rock",
          [x,o.position[1]+y-(tree ? .28 : h*.38),z],[w,h,w],
          tree?["#445e32","#325035"][i%2]:["#8d785e","#736753","#625f56"][i%3],i*137%360,false));
      }
    }
    return items;
  }
  if(area==="ridge"){
    if(!objects.some(o=>o.id==="ridge-bank-north")) return [];
    const {terrain}=alpineLandscape({seed:41,biome:"forest",levels:1,flicker:false,openForest:true});
    // The regional slopes use fewer columns than the standalone circuit.
    // Plant against the actual collision triangles and leave the exits open.
    const height=landSurvey(objects);
    return terrain.scenery.flatMap(o=>{
      const x=o.position[0]+ridgeX, z=o.position[2]+ridgeZ;
      if((x>ridgeX-82 && Math.abs(z-62)<26) || (Math.abs(x-ridgeX-12)<15 && z<62))return [];
      const y=height(x,z);
      if(y===undefined || y < -3)return [];
      const inset=o.piece==="scenic-rock"?o.size[1]*.35:.28;
      return [{...o,position:[x,y-inset,z] as V3}];
    });
  }
  const originals=area==="city"?downtownLots(41).map(building):airfieldScenery().flatMap(g=>g.items);
  const byId=new Map(originals.map(o=>[o.id,o]));
  return objects.flatMap(o=>{
    const src=byId.get(o.id);
    if(!src || o.piece!==src.piece || !["city-building","terminal-hall","hangar","office"].includes(o.piece)) return [];
    const parts=src.parts.filter(p=>p.solid===false);
    return parts.length?[{...o,parts,solid:false}]:[];
  });
}

// The remote floor retains its fitted miter and incline. Derive the paint
// in current slab coordinates so moving or resizing it also moves the lines.
export function paintedParts(item:LayoutObject) {
  if(item.piece!=="excavated-road" || item.parts.length!==1) return item.parts;
  const slab=item.parts[0], run=excavationRun(item);
  if(!run || run.width<8.9) return item.parts;
  const tilted=!!slab.rise, axis=tilted?0:2, span=item.size[axis], width=item.size[2-axis];
  const y=slab.position[1]+slab.size[1]/2+.018/item.size[1], h=.018/item.size[1];
  const length=Math.hypot(run.b[0]-run.a[0],run.b[2]-run.a[2]);
  return [slab,...[-4.3,-.12,.12,4.3].map(s=>{
    const edge=Math.abs(s)>1;
    const size:V3=[.12/width,h,(length+(edge ? .36 : .04))/span];
    const position:V3=[s/width,y,0];
    if(tilted){size.reverse();position.reverse();position[2]*=-1;}
    const rise=(run.b[1]-run.a[1])*size[axis]*span/length/item.size[1];
    if(tilted)position[1]-=slab.position[0]*rise/size[axis];
    return {shape:"box" as const,position,size,solid:false,color:edge?"#e3e3d9":"#e9b949",...(tilted?{rise}:{})};
  })];
}
