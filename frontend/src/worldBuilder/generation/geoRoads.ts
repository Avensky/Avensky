import { geographicWalkHeight } from "./urbanFootprint.ts";
import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import type { Point, StreetGraph } from "./geoStreets.ts";
import { colliderBox } from "./excavation.ts";
import { landscapeRoad } from "./lakeAster.ts";
import type { districtTerrain } from "./geoTerrain.ts";

// Sidewalks follow the same grade as the street slab, keeping a clear
// opening at either end. They never add lanes to the driving graph.
export function sidewalk(id:string,a:V3,b:V3,side:number,lo:number,hi:number){
  const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz),t=(lo+hi)/2/len;
  const rise=(b[1]-a[1])*(hi-lo)/len,h=Math.max(.62,Math.abs(rise)/3.98);
  const walk=colliderBox(id,"sidewalk",
    [a[0]+dx*t+side*dz*7.05/len,a[1]+(b[1]-a[1])*t+geographicWalkHeight-h,a[2]+dz*t-side*dx*7.05/len],
    [hi-lo,h,1.9],"#c6bba3",-Math.atan2(dz,dx)*180/Math.PI);
  walk.name="Sidewalk";
  walk.parts[0].rise=rise/h;
  walk.parts.push({shape:"box",position:[0,1+.007/h,side*.436],size:[1,.014/h,.125],rise:rise/h,solid:false,color:"#e7dbbe"});
  return walk;
}

export function geoRoads(graph:StreetGraph,{height,stations}:ReturnType<typeof districtTerrain>){
  const roads:LayoutObject[]=[],walks:LayoutObject[]=[];
  const objectsByEdge:LayoutObject[][]=[];
  let distance=0;
  for(const [index,edge] of graph.edges.entries()){
    const roadStart=roads.length,walkStart=walks.length;
    const [x,z]=graph.nodes[edge.a],dest=graph.nodes[edge.b];
    const dx=dest[0]-x,dz=dest[1]-z,span=Math.hypot(dx,dz);
    const cuts=[0,...stations.filter(u=>u>Math.min(x,dest[0]) && u<Math.max(x,dest[0]))
      .map(u=>(u-x)/dx).sort((p,q)=>p-q),1];
    const point=(t:number):V3=>[x+dx*t,height(x+dx*t,z+dz*t),z+dz*t];
    let serial=0;
    for(let k=1;k<cuts.length;k++){
      const start=cuts[k-1],dt=cuts[k]-start,count=Math.ceil(span*dt/280);
      for(let i=0;i<count;i++){
        const u=start+i*dt/count,v=start+(i+1)*dt/count;
        const a=point(u),b=point(v),length=span*(v-u);
        const key="geo-"+index+"-"+serial++;
        const [road]=landscapeRoad([a,b],key,()=>edge.name);
        road.name=edge.name;
        // Leave the middle of each junction unpainted. Only the first and
        // last slabs are trimmed. They sit on a level 10 m landing.
        const left=u===0?7.2:0,right=v>.999999?7.2:0;
        if(left || right){
          const painted=length-left-right;
          if(painted<.5)road.parts.length=1;
          else for(const stripe of road.parts.slice(1)){
            stripe.size[2]=painted/road.size[2];
            stripe.position[2]=(left-right)/2/road.size[2];
          }
          if(span>34)for(const side of [-1,1]){
            if(side<0 ? !left : !right)continue;
            for(let n=-5;n<=5;n++)road.parts.push({shape:"box",color:"#e1ded0",solid:false,
              position:[n*.86/road.size[0],1.036,side*(length/2-8.6)/road.size[2]],
              size:[.44/road.size[0],.036,1.9/road.size[2]]});
          }
        }
        const lo=Math.max(0,9-span*u),hi=Math.min(length,span-9-span*u);
        if(hi-lo>.3)for(const s of [-1,1])walks.push(sidewalk(key+"-walk-"+s,a,b,s,lo,hi));
        roads.push(road);
        distance+=Math.hypot(length,a[1]-b[1]);
        if(roads.length>350)throw Error("Too many grade changes. Choose Flat or a smaller street selection.");
      }
    }
    objectsByEdge.push([...roads.slice(roadStart),...walks.slice(walkStart)]);
  }
  // Support the outside wheel of a turn, including the missing quadrant
  // where two centerlines meet at the edge of the district.
  const junctions=graph.nodes.map(([x,z],i)=>{
    const pad=colliderBox("geo-junction-"+i,"harbor-forecourt",[x,height(x,z)-.52,z],[12.36,.51,12.36],"#424749");
    pad.name="Junction apron";
    return pad;
  });
  return {roads,walks,junctions,distance,objectsByEdge};
}

export function streetSegments(graph:StreetGraph):[Point,Point][]{
  return graph.edges.map(e=>[graph.nodes[e.a],graph.nodes[e.b]]);
}
