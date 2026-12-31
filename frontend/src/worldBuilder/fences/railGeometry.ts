import {lampStations} from "../generation/highwayLamps.ts";
import {BufferGeometry,Mesh,Vector3,type Object3D} from "three";
import type {GLTF} from "three/examples/jsm/loaders/GLTFLoader.js";
import highways from "../../../../avenlab-server/src/assets/models/highway-rails.json" with {type:"json"};
import profiles from "../../../../avenlab-server/src/assets/models/rail-runs.json" with {type:"json"};

// The curved viaduct shares a material between elevated rail and fascia.
// Compare a triangle to its nearest station along the graded edge.
function nearestEdge(runs:number[][][],x:number,z:number){
  let best=Infinity,y=0;
  for(const run of runs)for(let i=1;i<run.length;i++){
    const a=run[i-1],b=run[i],dx=b[0]-a[0],dz=b[2]-a[2];
    const t=Math.min(1,Math.max(0,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz)));
    const d=(x-a[0]-dx*t)**2+(z-a[2]-dz*t)**2;
    if(d<best){best=d;y=a[1]+(b[1]-a[1])*t;}
  }
  return {y,distanceSquared:best};
}

// Applied once to the verified private GLB before cloning. Each strip rule
// specifies a material and optionally min Y, max Y, min |Z| and deck-relative cut.
export function stripFixedRails(id:string,{scene,parser}:Pick<GLTF,"scene"|"parser">){
  if(!Object.hasOwn(profiles,id))return;
  const profile=profiles[id as keyof typeof profiles];
  scene.traverse(node=>{
    if(!(node instanceof Mesh))return;
    const material=parser.associations.get(node.material)?.materials;
    const rule=profile.strip.find(r=>r[0]===material);
    if(!rule)return;
    if(rule.length===1){node.visible=false;return;}
    const [,low,high=Infinity,offset=0,graded]=rule;
    const g=node.geometry,idx=g.getIndex(),p=g.getAttribute("position");
    const keep:number[]=[];
    for(let i=0;i<(idx?.count??p.count);i+=3){
      const a=idx?idx.getX(i):i,b=idx?idx.getX(i+1):i+1,c=idx?idx.getX(i+2):i+2;
      const y=(p.getY(a)+p.getY(b)+p.getY(c))/3;
      const z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3;
      if(y>=low && y<=high && Math.abs(z)>=offset &&
        (!graded || y>nearestEdge(profile.runs,(p.getX(a)+p.getX(b)+p.getX(c))/3,z).y+.18))continue;
      keep.push(a,b,c);
    }
    g.setIndex(keep);
  });
}

// All connector LODs and the wireframe collision GLB share the inlet frame.
// The loader cache also serves the original catalog thumbnails. Give each
// mounted clone its own filtered index and leave the cached geometry intact.
export function stripHighwayEdges(piece:string,root:Object3D,lampMask?:number){
  const owned:BufferGeometry[]=[];
  if(!Object.hasOwn(highways,piece))return owned;
  // Match strip_highway_edges on the server. Lamp masts share steel with
  // the rails, and some bend triangles span well beyond the shoulder.
  const mast=/^kit-highway_2[567]_/.test(piece)?3.1:2.2;
  const lamps=lampStations(piece);
  const {runs}=highways[piece as keyof typeof highways];
  root.updateMatrixWorld(true);
  const v=new Vector3();
  root.traverse(node=>{
    if(!(node instanceof Mesh))return;
    // The live batch supplies the lit lenses. Preview clones retain the baked ones.
    if(lampMask!==undefined && node.material.name==="lamp"){node.visible=false;return;}
    const g:BufferGeometry=node.geometry,p=g.getAttribute("position"),idx=g.index;
    const heights=new Float64Array(p.count);
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).applyMatrix4(node.matrixWorld);
      heights[i]=v.y-nearestEdge(runs,v.x,v.z).y;
    }
    const keep:number[]=[],filtered:BufferGeometry["groups"]=[];
    const groups=g.groups.length?g.groups:[{start:0,count:idx?.count??p.count,materialIndex:0}];
    for(const group of groups){
      const start=keep.length;
      for(let i=group.start;i<group.start+group.count;i+=3){
        const a=idx?idx.getX(i):i,b=idx?idx.getX(i+1):i+1,c=idx?idx.getX(i+2):i+2;
        const top=Math.max(heights[a],heights[b],heights[c]);
        if(top>=.18 && top<mast)continue;
        if(top>=mast && lampMask){
          // Steel includes the mast and arm. Assign the whole triangle to its
          // nearest surveyed footing, even where the connector curves or climbs.
          v.set((p.getX(a)+p.getX(b)+p.getX(c))/3, (p.getY(a)+p.getY(b)+p.getY(c))/3,
            (p.getZ(a)+p.getZ(b)+p.getZ(c))/3).applyMatrix4(node.matrixWorld);
          let best=Infinity,station=-1;
          for(let j=0;j<lamps.length;j++){
            const distance=(v.x-lamps[j][0])**2+(v.z-lamps[j][2])**2;
            if(distance<best){best=distance;station=j;}
          }
          if(station>=0 && (lampMask & (1<<station)))continue;
        }
        keep.push(a,b,c);
      }
      if(g.groups.length)filtered.push({start,count:keep.length-start,materialIndex:group.materialIndex});
    }
    if(keep.length===(idx?.count??p.count))return;
    const geometry=g.clone();
    geometry.groups=filtered;
    geometry.setIndex(keep);
    node.geometry=geometry;
    owned.push(geometry);
  });
  return owned;
}
