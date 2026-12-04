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
export function stripHighwayEdges(piece:string,root:Object3D){
  const owned:BufferGeometry[]=[];
  if(!Object.hasOwn(highways,piece))return owned;
  // H26 has long diagonal rail triangles extending inside the shoulder.
  // Its entire level deck is at Y=0 and all raised vertices belong to the rails.
  const levelBend=piece==="kit-highway_26_wide_bend44_level";
  const {runs}=highways[piece as keyof typeof highways];
  root.updateMatrixWorld(true);
  const v=new Vector3();
  root.traverse(node=>{
    if(!(node instanceof Mesh))return;
    const g:BufferGeometry=node.geometry,p=g.getAttribute("position"),idx=g.index;
    const raised=new Uint8Array(p.count);
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).applyMatrix4(node.matrixWorld);
      const edge=nearestEdge(runs,v.x,v.z),h=v.y-edge.y;
      if((levelBend || edge.distanceSquared<1) && h>=.18 && h<3.2)raised[i]=1;
    }
    if(!raised.includes(1))return;
    const geometry=g.clone(),keep:number[]=[];
    geometry.clearGroups();
    const groups=g.groups.length?g.groups:[{start:0,count:idx?.count??p.count,materialIndex:0}];
    for(const group of groups){
      const start=keep.length;
      for(let i=group.start;i<group.start+group.count;i+=3){
        const a=idx?idx.getX(i):i,b=idx?idx.getX(i+1):i+1,c=idx?idx.getX(i+2):i+2;
        if(!raised[a]&&!raised[b]&&!raised[c])keep.push(a,b,c);
      }
      if(g.groups.length)geometry.addGroup(start,keep.length-start,group.materialIndex);
    }
    geometry.setIndex(keep);
    node.geometry=geometry;
    owned.push(geometry);
  });
  return owned;
}
