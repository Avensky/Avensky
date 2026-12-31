import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { guidePost } from "./fixturePieces.ts";
import { colliderBox } from "./excavation.ts";
import { guardrailRun } from "./harborPieces.ts";
import { measuredPiece } from "./transport.ts";

// 90° double-loaded module, 9 × 18 ft spaces and a 24 ft two-way aisle.
// https://www.utah.gov/pmn/files/1214761.pdf#page=189
const foot=.3048;
export const stall=9*foot, depth=18*foot, aisle=24*foot, half=depth+aisle/2;
export const count=16, run=stall*count, floorHeight=4;
const landing=10, rampX=half+aisle/2;
export const garageLength=run+2*landing;

// Keep stable divider IDs, stall pivots and the server's 3 mm return offset
// identical across the original two-level garage and generated structures.
export function markBay(objects:LayoutObject[],id:string,label:string,side:number,y:number,z:number,k:number) {
  const x=side*(depth+aisle)/2, row=side<0?"W":"E";
  const edge=z-run/2+k*stall;
  objects.push(colliderBox(id+"-"+row+"-line-"+k,"bay-stripe",[x,y+.002,edge],
    [depth,.02,.095],k===2?"#e3b353":"#e3e6db",0,false));
  if (k<count) {
    const bay=colliderBox(id+"-"+row+"-"+(k+1),"parking-bay",[x,y+.003,edge+stall/2],
      [stall,.02,depth],k===1?"#deb455":"#eee7d4",side*90,false);
    // Mark the back of the space. The object pivot is the return pose.
    bay.parts[0].position=[0,.5,.435];
    bay.parts[0].size=[.63,1,.022];
    bay.name=label+" · "+row+(k+1);
    objects.push(bay);
  }
  return edge;
}

// Regional Drive stores a run per edge. Both clients and the server divide
// each one into independently detachable panels after loading the document.
function railRun(id:string,x:number,z:number,u:number,v:number,y:number,rise=0) {
  const run=colliderBox(id,"highway-guardrail",[(x+u)/2,y,(z+v)/2],
    [Math.hypot(u-x,v-z),1.05,.4],"#9da9aa",-Math.atan2(v-z,u-x)*180/Math.PI);
  run.parts[0].rise=rise/run.size[1];
  return [run];
}

export function passParking(front:number,levels:1|2,compact=false) {
  const rail=compact?railRun:guardrailRun;
  const objects:LayoutObject[]=[], z=front-garageLength/2;
  for (let level=0;level<levels;level++) {
    const y=level*floorHeight, id="garage-"+level;
    const slab=(name:string,x:number,mid:number,w:number,d:number,yaw=0,piece="garage-apron")=>
      objects.push(colliderBox(id+"-"+name,piece,[x,y-.26,mid],[w,.26,d],"#646966",yaw));
    slab("aisle",0,z,aisle,run,0,"road");
    for (const side of [-1,1]) {
      const x=side*(depth+aisle)/2, row=side<0?"W":"E";
      slab("row-"+row,x,z,depth,run);
      for (let k=0;k<=count;k++) {
        const edge=markBay(objects,id,"Level "+(level+1),side,y,z,k);
        if (level===0 && levels===2 && k%4===0) {
          objects.push(measuredPiece(id+"-"+row+"-pier-"+k,"wb-parking-pillar-pt01",[side*(half-.65),0,edge]));
        }
      }
      const mid=z+side*(run+landing)/2, wraps=levels===2 && side===(level===0?-1:1);
      // The entire landing forms a cross aisle. The ramp is outside the
      // slabs, with a clear turn between its end and the central aisle.
      slab("turn-"+row,wraps?aisle/2:0,mid,2*half+(wraps?aisle:0),landing,0,wraps?"garage-ramp-turn":"garage-turn");
      if (level===1 || side<0) objects.push(...rail(id+"-cap-"+row,-half,mid+side*landing/2,half+(wraps?aisle:0),mid+side*landing/2,y));
      if (level===1) {
        objects.push(...rail(id+"-edge-"+row,side*half,z-run/2,side*half,z+run/2,y));
        for(const edge of [-half,half+(wraps?aisle:0)]) {
          objects.push(...rail(id+"-corner-"+row+(edge<0?"-W":"-E"),edge,mid-landing/2,edge,mid+landing/2,y));
        }
      }
    }
  }
  if (levels===2) {
    const ramp=colliderBox("garage-ramp","exchange-ramp",[rampX,1,z],[run,1,aisle],"#525b63",-90);
    ramp.parts[0].rise=4;
    objects.push(ramp);
    for (const side of [-1,1]) {
      const x=rampX+side*aisle/2;
      objects.push(...rail("garage-slope-"+(side+1),x,z-run/2,x,z+run/2,2,4));
    }
    for (let i=0;i<8;i++) {
      const id="garage-strip-"+i, station=z-run/2+(i+.5)*run/8;
      objects.push(colliderBox(id,"pass-light",[0,3.56,station],[3.2,.08,.18],"#ffefd0",0,false));
      // Alternate between rows at the outer ends of bay dividers, clear of the columns.
      if (i%2===0) objects.push(guidePost(id,[(i%4===0?-1:1)*(half-.39),0,station]));
    }
  }
  return objects;
}

export function parkingReturns(objects:readonly LayoutObject[]) {
  return objects.filter(o=>o.piece==="parking-bay").map(o=>({
    id:o.id,position:[o.position[0],o.position[1]-.003,o.position[2]] as V3,yaw:o.yaw
  }));
}
