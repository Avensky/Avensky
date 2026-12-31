import type { LayoutObject, V3 } from "../document/layoutDocument.ts";

export const parkBenchSize:V3=[1.8964,.9555,.5654];
export const parkBenchPiece="stage-prop-166";

// Dimensions in metres, measured in catalog-local coordinates. The rider's
// hips settle 15 mm behind the anchor. On 01 keep them off the central seam.
export const benchDesigns=[
  {piece:parkBenchPiece,key:"park" as const,label:"Park Bench",size:parkBenchSize,top:.4402,hip:.038,
    boards:[[-.0852,-.0162],[.0003,.0694],[.093,.162],[.18,.249]],posts:[-.92,.92]},
  {piece:"stage-prop-224",key:"b01" as const,label:"Bench 01",size:[2.3264,1.0151,.671] as V3,top:.4728,hip:.065,
    boards:[[-.2131,-.005],[.0585,.2665]],posts:[-1.006,0,1.005]},
  {piece:"stage-prop-225",key:"b02" as const,label:"Bench 02",size:[1.5,.921,.6779] as V3,top:.4653,hip:.1372,
    boards:[[-.0503,.0416],[.0929,.1848],[.2329,.3247]],posts:[-.65,.65]},
];
export const benchDesign=(piece:string)=>benchDesigns.find(p=>p.piece===piece);

// The street batches and the editor proxy use the same normalized slats.
export function parkBenchParts(piece=parkBenchPiece) {
  const parts:[V3,V3,string][]=[];
  const design=benchDesign(piece);
  if(!design) return parts;
  const {size:[w,h,d],key,boards,posts,top}=design;
  const metal="#364956",wood="#996741",rear=boards[0][0],front=boards[boards.length-1][1];
  function part(x:number,y:number,z:number,a:number,b:number,c:number,color=metal) {
    parts.push([[x/w,y/h,z/d],[a/w,b/h,c/d],color]);
  }
  for(const [start,end] of boards) part(0,top-.026,(start+end)/2,w,.052,end-start,wood);
  const back=key==="park"?-.14:key==="b01"?-.2274:-.128;
  for(const x of posts) {
    part(x,.032,0,.056,.064,d*.91);
    part(x,(top-.1)/2,front-.068,.055,top-.1,.066);
    part(x,top-.085,(rear+front)/2,.055,.066,front-rear+.05);
    part(x,h/2,back-.094,.055,h,.067);
    part(x,top-.085,(back+rear)/2-.046,.055,.066,rear-back+.1);
    if(key==="park") {
      part(x,.55,front-.068,.055,.35,.066);
      part(x,.726,-.016,.055,.044,d*.84);
    }
  }
  if(key==="b02") {
    for(let i=0;i<4;i++) {
      const z=back-.026*i,y=.594+.092*i;
      part(0,y,z-.024,w,.08,.048,wood);
      for(const x of posts) part(x,y,back-.045-.013*i,.05,.033,.1-.026*i);
    }
  } else {
    for(const y of [h-.29,h-.108]) part(0,y,back-.033,w,.16,.066,wood);
  }
  return parts;
}
export type BenchMount={id:string;x:number;y:number;z:number;yaw:number};
export const setback=.78;
const round=(v:number)=>+v.toFixed(5);

// Feet are the unobstructed standing point, in metres. Local +Z faces out.
export function benchSeats({id,x,y,z,yaw}:BenchMount,height:number,offsets:number[]) {
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return offsets.map((u,index)=>({
    id:id+"-"+index, height:round(height), yaw:round(yaw),
    feet:[round(x+c*u+s*setback),round(y),round(z-s*u+c*setback)] as V3,
  }));
}
export function catalogBenchSeats(item:Pick<LayoutObject,"piece"|"id"|"position"|"size"|"yaw">) {
  const design=benchDesign(item.piece);
  if(!design) return [];
  const {id,position:[x,y,z],size:[w,h,d]}=item;
  const top=h*design.top/design.size[1],yaw=item.yaw*Math.PI/180;
  if(![x,y,z,w,h,d,yaw].every(Number.isFinite) ||
    w<.8||w>2.4||top<.39||top>.57||d<.45||d>.7) return [];
  const dz=d*design.hip/design.size[2]+.015;
  const offsets=w>=2.16&&design.key==="b01"?[-.31*w,0,.31*w]:w>=1.45?[-w*.24,w*.24]:[0];
  return benchSeats({id,x:x+Math.sin(yaw)*dz,y,z:z+Math.cos(yaw)*dz,yaw},top,offsets);
}
