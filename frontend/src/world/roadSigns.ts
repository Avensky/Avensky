import type { BufferGeometry } from "three";

// Local +Z faces approaching traffic. Posts start at grade, all panel
// positions refer to the centre of the sign. Dimensions in metres.
export type RoadSign={
  position:[number,number,number]; yaw:number; width:number; height:number;
} & (
  {kind:"post"} |
  {kind:"street"; text:string; both?:boolean; color?:"blue"} |
  {kind:"stop"} |
  {kind:"no-left-or-u"} |
  {kind:"guide"; text:string; arrows:number} |
  {kind:"exit"; text:string; number:string; distance?:string} |
  {kind:"gore"; number:string}
);

const signs=new WeakMap<BufferGeometry,RoadSign[]>();
export function signSchedule() {
  const list:RoadSign[]=[];
  return {
    sign:(site:RoadSign)=>list.push(site),
    bind:(geometry:BufferGeometry)=>{ if(list.length) signs.set(geometry,list); },
  };
}
export function roadSigns(layers:readonly {geometry:BufferGeometry}[]) {
  return layers.flatMap(({geometry})=>signs.get(geometry)??[]);
}

// Only the inbound driver sees the octagon. The perpendicular blade
// reads from both directions on the intersecting road.
export function stopAssembly(sign:(site:RoadSign)=>void,[x,y,z]:number[],yaw:number,across:string,along:string) {
  const u=x+Math.sin(yaw)*.08,v=z+Math.cos(yaw)*.08;
  sign({kind:"post",position:[x,y-.06,z],yaw,width:.116,height:3.335});
  sign({kind:"stop",position:[u,y+2.30,v],yaw,width:.91,height:.91});
  sign({kind:"street",position:[u,y+3.04,v],yaw,width:Math.max(1.92,across.length*.23),height:.45,text:across});
  sign({kind:"street",position:[x,y+3.50,z],yaw:yaw+Math.PI/2,width:Math.max(1.92,along.length*.21),
    height:.45,text:along,both:true});
}
