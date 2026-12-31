import { buildPalmExit } from "../worldBuilder/roads/palmExit.ts";
import { terrainIndices } from "../worldBuilder/document/terrainGrid.ts";
import type { V3 } from "../worldBuilder/document/layoutDocument.ts";
import { drawStudy, type Face } from "./studyRaster.ts";

// Draw the same editable layout as My world, including its bank, painted
// arrows and signals. No session, vehicle controls or private road downloads.
function model() {
  const {layout,paths}=buildPalmExit();
  const faces:Face[]=[];
  for(const obj of layout.objects) {
    if(obj.terrain) {
      const pts=obj.terrain.points.map(p=>p.map((v,j)=>obj.position[j]+v*obj.size[j]) as V3);
      const indices=terrainIndices(obj.terrain);
      const soil=obj.terrain.surface==="dirt";
      let bank=0x849054;
      for(let i=0;i<indices.length;i+=3) {
        const a=pts[indices[i]],b=pts[indices[i+1]],c=pts[indices[i+2]];
        // The two triangles in a terrain cell start on different edges.
        // Measure both transverse edges of the quad once. A longitudinal
        // grade on a nearly north-south edge is not a vertical dirt wall.
        if(soil && i%6===0) {
          const d=pts[indices[i+5]];
          const slope=((c[1]-a[1])+(d[1]-b[1]))/((c[0]-a[0])+(d[0]-b[0]));
          const amount=Math.min(1,Math.abs(slope)*1.6);
          const red=Math.round(132+27*amount),green=Math.round(144-18*amount);
          bank=red*65536+green*256+84;
        }
        const color=soil?bank:obj.solid?0x424951:
          obj.color==="#e4b638"?0xffbb32:0xfffcee;
        faces.push([a,b,c,color]);
      }
    } else {
      // The only non-terrain parts here are the axis-aligned signal boxes.
      const [x,y,z]=obj.position,[w,h,d]=obj.size;
      const corner=(i:number):V3=>[x+(i&1?w:-w)/2,y+(i&2?h:0),z+(i&4?d:-d)/2];
      const color=parseInt(obj.color.slice(1),16);
      for(const [a,b,c,k] of [[0,1,3,2],[4,5,7,6],[0,4,6,2],[1,5,7,3],[0,1,5,4],[2,3,7,6]])
        faces.push([corner(a),corner(b),corner(c),color],[corner(c),corner(k),corner(a),color]);
    }
  }
  const lanes=paths.map(({points,metres})=>{
    const stations=[0], grades:number[]=[];
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],d=Math.hypot(b[0]-a[0],b[2]-a[2]);
      stations.push(stations[i-1]+d);
      grades.push((b[1]-a[1])*100/d);
    }
    const at=(s:number,up=0):V3=>{
      let i=1;
      while(i<points.length-1 && stations[i]<s)i++;
      const f=(s-stations[i-1])/(stations[i]-stations[i-1]);
      return points[i-1].map((v,j)=>v+(points[i][j]-v)*f+(j===1?up:0)) as V3;
    };
    return {at,info:{length:metres,laneCount:2,gradeMin:Math.min(...grades),gradeMax:Math.max(...grades)}};
  });
  return {faces,lanes};
}
let cached:ReturnType<typeof model>|undefined;
function route(site:string) {
  const {faces,lanes}=cached??=model();
  return {faces,...lanes[site==="exit5a"?1:0]};
}

export function studyInfo(site:string){return route(site).info;}
const frames=new WeakMap<HTMLCanvasElement,{image:ImageData;depth:Float32Array}>();
export function disposeStudy(canvas:HTMLCanvasElement){frames.delete(canvas);}
export function renderStudy(canvas:HTMLCanvasElement,site:string,camera:string,progress:number) {
  const ctx=canvas.getContext("2d");
  if(!ctx)throw Error("Missing road canvas");
  const {width,height}=canvas;
  let frame=frames.get(canvas);
  if(!frame||frame.image.width!==width||frame.image.height!==height) {
    frame={image:ctx.createImageData(width,height),depth:new Float32Array(width*height)};
    frames.set(canvas,frame);
  }
  const {faces,at,info}=route(site);
  // Spend more of the scrub range at the signal and on the steering arc.
  const p=Math.min(1,Math.max(0,progress));
  const s=p<.30?655*p/.30:p<.78?655+135*(p-.30)/.48:790+(info.length-806)*(p-.78)/.22;
  const [x,y,z]=at(s);
  const aerial=camera==="aerial";
  const eye:V3=camera==="driver"?at(s,1.46):aerial?[x+42,y+80,z-48]:[x+113,y+26,z-61];
  const look:V3=camera==="driver"?at(s+10,.68):at(s+9);
  let view=faces;
  if(aerial) {
    // Mark the current lane and heading in the aerial view only.
    const [u,,v]=at(s+1), length=Math.hypot(u-x,v-z);
    const dx=(u-x)/length,dz=(v-z)/length;
    const marker=(forward:number,right:number):V3=>{
      const [a,h,b]=at(s+forward);
      return [a-right*dz,h+.15,b+right*dx];
    };
    const tip=marker(2.7,0),tail=marker(-.9,0);
    view=faces.concat([
      [tip,marker(-2,-1.47),tail,0x34efdd],
      [tip,tail,marker(-2,1.47),0x00bdaa],
    ] as Face[]);
  }
  drawStudy(frame.image,frame.depth,view,eye,look,aerial?74:82);
  ctx.putImageData(frame.image,0,0);
}
