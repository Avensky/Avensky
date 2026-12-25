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
export function palmSurface(design=true) {
  const objects:LayoutObject[]=[patch("palm-pavement",range(18,-18),"#4a4e52"),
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
  }
  if(design) for(const side of [-1,1]) {
    const key=side<0?"north":"south";
    for(const [a,b] of [[14,106],[128,217]]) {
      paint(key+"-bike-"+a,side*15.5,1.8,"#24786e",a,b,.011);
      paint(key+"-separator-"+a,side*14,.6096,"#e0d9c9",a,b,.15);
      paint(key+"-edge-"+a,side*13.35,.16,"#f8f7ef",a,b);
      for(let s=a;s+3<b;s+=10) for(const z of [6.55,9.9])
        paint(key+"-dash-"+s+"-"+Math.round(z*10),side*z,.15,"#f2efdf",s,s+3);
      for(let s=a+6,i=0;s<b-3;s+=12,i++){
        const piece=i%3===0?"harbor-lamp":i%3===1?"coastal-feather-palm":"street-tree";
        const pos=point(s,side*19.2);
        if(piece==="street-tree"){
          objects.push({id:key+"-tree-"+s,name:"Street tree",piece,position:pos,size:[3.5,6,3.5],yaw:i*31,
            solid:false,locked:false,color:"#487148",parts:[{shape:"box",position:[0,.5,0],size:[1,1,1],solid:false}]});
        } else {
          const spec=pieceById(piece)!;
          if(piece==="harbor-lamp") pos[2]-=side*spec.parts[0].position[2]*spec.size[2];
          const item=makePieceObject(spec,key+"-fixture-"+s,spec.label,pos,side<0?180:0);
          item.solid=false; objects.push(item);
        }
      }
    }
    paint(key+"-median",side*3.2,.16,"#efbd51",14,215);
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