import approaches from "./palm-approaches.json" with { type: "json" };
import {medianPlanting,medianSection,type MedianPlan} from "../src/worldBuilder/generation/medianPlan.ts";
import data from "./palm-d24.json" with { type: "json" };
import { emptyLayout, makePieceObject, parseLayout, pieceById, type LayoutObject, type V3 } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { authoredSurfaceHeight } from "../src/worldBuilder/generation/authoredSurfaceHeight.ts";

export const length = data.samples.at(-1)![0];
const rows=data.samples;
const datum=5; // local preview origin only
function at(i:number,z:number) {
  const k=Math.floor(z), f=z-k;
  return rows[i][23+k]*(1-f)+rows[i][23+Math.min(22,k+1)]*f-datum;
}
export function point(s:number,z:number,lift=0):V3 {
  const b=rows.findIndex(r=>r[0]>=s), a=Math.max(0,b-1);
  if (b<0 || s<0 || Math.abs(z)>22) throw Error("Outside survey");
  const t=a===b?0:(s-rows[a][0])/(rows[b][0]-rows[a][0]);
  return [s-length/2,at(a,z)*(1-t)+at(b,z)*t+lift,z+data.southShift[a]*(1-t)+data.southShift[b]*t];
}
function patch(id:string, columns:number[], color:string, start=0, end=length, lift=0) {
  const stations=[start,...rows.map(r=>r[0]).filter(x=>x>start && x<end),end];
  return terrainPatch(id,id,stations.map(s=>columns.map(z=>point(s,z,lift))),color,"terrain-grid","firm");
}
const range=(high:number,low:number)=>Array.from({length:high-low+1},(_,i)=>high-i);
export const islands: MedianPlan[]=[
  {start:15,end:105,half:2.9,nose:3,pocket:{at:"start",width:3.25,storage:46,taper:30}},
  {start:127,end:217,half:2.9,nose:3}
];

// The pavement triangles run from the high-z edge of the next row to
// the low-z edge of the preceding row. Use the same split for thin paint.
function contact(s:number,z:number,h=0):V3 {
  const p=point(s,z), b=Math.max(1,rows.findIndex(r=>r[0]>=s)), a=b-1;
  const t=(s-rows[a][0])/(rows[b][0]-rows[a][0]), top=Math.ceil(z), u=top-z;
  p[1]=h+(t+u<=1 ? at(a,top)*(1-t-u)+at(b,top)*t+at(a,top-1)*u
    : at(b,top-1)*(t+u-1)+at(a,top-1)*(1-t)+at(b,top)*(1-u));
  return p;
}

function intersections(objects:LayoutObject[]){
  const add=(id:string,grid:V3[][],color:string)=>{
    const patch=terrainPatch(id,id,grid,color,"terrain-grid","firm");
    patch.solid=false;
    objects.push(patch);
  };
  for(const {name,side,sections} of approaches){
    const grid=sections.map(row=>row.map(([s,z,y]):V3=>{
      const t=Math.max(0,Math.min(length,s));
      const shift=point(t,0)[2];
      // Join the survey mesh, including its longitudinal interpolation along
      // the side roads. Outside the envelope retain the sampled heights.
      if(t===s && Math.abs(z)<=22) return contact(s,z,side ? .02 : 0);
      return [s-length/2,y-datum,z+shift];
    }));
    if(side){
      // Follow all the one-metre sidewalk columns at the street openings.
      for(const j of [1,0]){
        const mid=grid[j].map(([x,y,z],k):V3=>{
          const s=x+length/2;
          return s>=0 && s<=length ? contact(s,side*(19+j*2),.022)
            : [x,(y+grid[j+1][k][1])/2,(z+grid[j+1][k][2])/2];
        });
        grid.splice(j+1,0,mid);
      }
    }
    if(side<0 || (side===0 && name==="10th")) grid.forEach(row=>row.reverse());
    add("mouth-"+name+"-"+side,grid,"#494e54");
  }
  // Westbound on Palm travels toward decreasing station. Driver left is +Z.
  for(const s of [25,49]){
    const color="#faf8ee", z=-1.55;
    const mark=(suffix:string,rows:number[][])=>add("left-"+s+"-"+suffix,
      rows.map(([a,b,c,d])=>[contact(s+a,z+b,.021),contact(s+c,z+d,.021)]),color);
    mark("shaft",[[2.9,.18,2.9,-.18],[0,.18,0,-.18],[-.34,.25,-.54,-.08],
      [-.56,.49,-.88,.31],[-.56,.70,-.92,.70]]);
    mark("head",[[-1.50,.65,.02,.65],[-.77,1.40,-.71,1.40]]);
  }
  const signal=makePieceObject(pieceById("parkway-signal-main")!,"ninth-westbound-signal",
    "9th · westbound signal study",point(10,-18.2),90);
  signal.solid=false;
  objects.push(signal);
  for(const [i,plan] of islands.entries()){
    const stations=Array.from({length:Math.round((plan.end-plan.start)*2)+1},(_,k)=>plan.start+k/2)
      .filter(s=>s-plan.start<=plan.nose || plan.end-s<=plan.nose ||
        s%2===0 || (plan.pocket && Number.isInteger(s) && s>=plan.start+plan.pocket.storage));
    const profile=stations.map(s=>({s,...medianSection(plan,s)!}));
    const row=(s:number,z:number,h:number)=>contact(s,z,h);
    add("bed-"+i,profile.map(({s,north,south})=>Array.from({length:9},(_,k)=>
      row(s,south-.15-(south-north-.3)*k/8,.086))),"#b7a486");
    for(const side of [-1,1]){
      add("curb-"+i+"-"+side,profile.map(({s,north,south})=>{
        const z=side>0?south:north;
        const v=[row(s,z,.003),row(s,z,.14),row(s,z-side*.16,.14),row(s,z-side*.16,.075)];
        return side>0?v:v.reverse();
      }),"#d5cdb8");
      add("yellow-"+i+"-"+side,profile.map(({s,north,south})=>{
        const z=(side>0?south:north)+side*.16;
        return [row(s,z+.065,.014),row(s,z-.065,.014)];
      }),"#edb640");
    }
    for(const s of [plan.start,plan.end]){
      const {north,south}=medianSection(plan,s)!;
      add("nose-"+i+"-"+s,[[row(s,south,0),row(s,north,0)],
        [row(s,south,.14),row(s,north,.14)]],"#d5cdb8");
    }
    for(const [j,{s,z,width}] of medianPlanting(plan,10,3.5).entries()){
      const pos=contact(s,z,.085);
      if(j%4===1 && width>4.5){
        const palm=makePieceObject(pieceById("coastal-feather-palm")!,"median-palm-"+i+"-"+j,
          "Median fan palm",pos,j*47);
        palm.size=[4.2,14+((j*3+i)%8),4.2]; palm.solid=false; objects.push(palm);
      }
    }
  }
}

// Understorey is a visual layer owned by each bed, never a tree or collider.
export function palmBeds(){
  return islands.map((plan,i)=>({
    ownerId:"bed-"+i,geometryKey:"palm-d24-"+i,trees:[],sourceTreeIndices:[],
    shrubs:medianPlanting(plan,10,3.5).flatMap(({s,z,width},j)=>{
      if(j%4===1 && width>4.5) return [];
      return (width>3.6?[-.72,.72]:[0]).map((offset,k)=>{
        const w=Math.min(width-.55,1.1+.18*((j+k)%3));
        return {id:"median-shrub-"+i+"-"+j+"-"+k,
          species:(j+k)%2?"chamise" as const:"laurel-sumac" as const,
          position:contact(s,z+offset,.086),size:[w,.54+.09*((j+k)%3),w] as V3,
          yaw:(j*53+k*79)*Math.PI/180,radius:w/2,
          color:["#779156","#97a666","#587949"][(j+k)%3]};
      });
    })
  }));
}
export function palmSurface(design=true) {
  const objects:LayoutObject[]=[patch("palm-pavement",range(18,-18),"#626265"),
    patch("north-walk",range(-18,-22),"#c7bbab"),patch("south-walk",range(22,18),"#c7bbab")];
  // Deliberately isolate inferred paint and planting from the sampled solid.
  function paint(id:string,z:number,w:number,color:string,s:number,e:number,lift=.009) {
    const separator=id.includes("separator");
    const left=z-w/2,right=z+w/2;
    const columns=separator?[right,right,left,left]:[right,...range(Math.floor(right),Math.ceil(left)).filter(x=>x>left && x<right),left];
    const cuts=new Set([s,e]);
    for(let i=1;i<rows.length;i++) {
      const a=rows[i-1][0],b=rows[i][0];
      if(b<s || a>e) continue;
      // Clip to the same diagonal as the terrain triangles.
      for(const lateral of [0,...columns]){
        const t=Math.ceil(lateral)-lateral;
        const station=a+(b-a)*t;
        if(station>s+1e-5 && station<e-1e-5) cuts.add(station);
      }
    }
    const grid=[...cuts].sort((a,b)=>a-b).map(station=>columns.map((lateral,j)=>{
      const p=point(station,lateral);
      const hit=authoredSurfaceHeight([objects[0]],p[0],p[2]);
      if(hit===undefined) throw Error("Missing pavement support");
      p[1]=hit+(separator && (j===0 || j===3)?0:lift);
      return p;
    }));
    const o=terrainPatch(id,id,grid,color,"terrain-grid","firm");
    o.solid=false; objects.push(o);
    if(separator) for(const [j,r] of [grid[0],grid.at(-1)!].entries()){
      const cap=terrainPatch(id+"-cap-"+j,"Separator end",[[r[0],r[3]],[r[1],r[2]]],color);
      cap.solid=false;objects.push(cap);
    }
  }
  if(design) for(const side of [-1,1]) {
    const key=side<0?"north":"south";
    for(const [a,b] of [[14,106],[128,217]]) {
      paint(key+"-bike-"+a,side*15.5,1.8,"#658a78",a,b,.011);
      paint(key+"-separator-"+a,side*14,.6096,"#e0d9c9",a,b,.15);
      paint(key+"-edge-"+a,side*13.35,.16,"#f8f7ef",a,b);
      for(let s=a;s+3<b;s+=10) for(const z of [6.55,9.9])
        paint(key+"-dash-"+s+"-"+Math.round(z*10),side*z,.15,"#f2efdf",s,s+3);
      for(let s=a+6,i=0;s<b-3;s+=12,i++){
        const piece=i%3===0?"harbor-lamp":i%3===1?"coastal-feather-palm":"stage-tree-birch-1";
        const pos=contact(s,side*19.2);
        const spec=pieceById(piece)!;
        if(piece==="harbor-lamp") pos[2]-=side*spec.parts[0].position[2]*spec.size[2];
        const item=makePieceObject(spec,key+"-fixture-"+s,spec.label,pos,side<0?180:0);
        if(piece==="coastal-feather-palm") item.size=[4.5,14+((s+side*3)%8),4.5];
        if(piece==="stage-tree-birch-1") item.size=[3.5,8.4,3];
        item.solid=false;
        objects.push(item);
        if(i===1 || i===4){
          const prop=pieceById(i===1?"harbor-bin":"harbor-news")!;
          const rear=makePieceObject(prop,key+"-rear-"+s,prop.label,contact(s+3,side*21.2),side<0?180:0);
          rear.solid=false;
          objects.push(rear);
        }
      }
    }
    for(const s of [108,111,114,117,120,123,126])
      paint(key+"-bike-cross-"+s,side*15.5,1.8,"#769883",s,s+1.45,.017);
  }
  if(design){
    intersections(objects);
    paint("ninth-wb-stop", -6.65,13.55,"#f6f3de",14.1,14.55,.018);
    for(let j=-14;j<=14;j++){
      paint("ninth-cross-"+(14+j),j*1.12,.5,"#f7f6e9",10,13,.019);
    }
    paint("pocket-white",-3.18,.14,"#faf7ee",15,61);
    for(const s of [63,69,75,81,87])
      paint("pocket-entry-"+s,-3.18,.14,"#faf7ee",s,s+2,.012);
  }
  return parseLayout({...emptyLayout("binational_practice"),ground:false,title:"Palm Avenue D24 surface review",objects});
}

export function residuals() {
  const surface=palmSurface(false).objects.slice(0,1);
  const sparse=[patch("three-point",[17,0,-17],"#494d50")];
  return [sparse,surface].map(mesh=>{
    const errors=data.checks.flatMap(([s,...ys])=>ys.map((y,i)=>{
      const z=i-16.5,[x,,worldZ]=point(s,z);
      const hit=authoredSurfaceHeight(mesh,x,worldZ);
      if(hit===undefined) throw Error("Uncovered station "+s);
      return {s,z,error:hit+datum-y};
    })).sort((a,b)=>Math.abs(a.error)-Math.abs(b.error));
    return {count:errors.length,mae:errors.reduce((a,p)=>a+Math.abs(p.error),0)/errors.length,
      p95:Math.abs(errors[Math.ceil(.95*errors.length)-1].error),worst:errors.at(-1)};
  });
}
