import { Box3, Matrix4, Mesh, MeshStandardMaterial, Vector3, type Object3D } from "three";

const workModels = new Set([
  "stage-city-bus","stage-van","review-sprinter-2006","stage-semi-truck-white-trailer","stage-garbage-truck",
  "stage-heavy-truck-01","stage-heavy-truck-02","stage-heavy-truck-03","stage-medium-truck",
  "stage-tatra-815","stage-zbl-excavator",
]);
export const supportsWorkPrint = (id:string) => workModels.has(id);
const protectedPart = /glass|window|windshield|tire|tyre|wheel|mirror|lens|light|lamp|grille|boom|bucket|track|rubber|chrome|decal|badge|interior|seat|ladder|fork|hydraulic/i;
type Surface = { mesh:Mesh; material:MeshStandardMaterial; local:Matrix4 };
export type WorkPanel = Surface & { center:Vector3; width:number; height:number; side:number };
const pitch = .09;

// Sample the outermost triangle at each point on both sides in vehicle space.
// Obstructions write depth too. Require a continuous patch of the same mesh,
// material and depth before offering a print. No guessed vehicle-sized plane.
export function workPanels(root:Object3D,id:string): WorkPanel[] {
  if (!supportsWorkPrint(id)) return [];
  root.updateWorldMatrix(true,true);
  const inverse = root.matrixWorld.clone().invert();
  const box = new Box3(), bounds = new Box3();
  const meshes: {mesh:Mesh; local:Matrix4}[] = [];
  root.traverseVisible(mesh=>{
    if (!(mesh instanceof Mesh) || "isInstancedMesh" in mesh || "isSkinnedMesh" in mesh) return;
    const local = new Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    bounds.union(box.copy(mesh.geometry.boundingBox).applyMatrix4(local));
    meshes.push({mesh,local});
  });
  const size = bounds.getSize(new Vector3()), mid = bounds.getCenter(new Vector3());
  if (!(size.x>1 && size.x<6 && size.y>1 && size.y<7 && size.z>3 && size.z<25)) return [];
  const cols=Math.floor(size.z/pitch), rows=Math.floor(size.y/pitch);
  const grids = [1,-1].map(side=>({side, depth:new Float32Array(rows*cols), keys:new Int32Array(rows*cols)}));
  const surfaces:Surface[]=[];
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),ab=new Vector3(),ac=new Vector3();
  for (const {mesh,local} of meshes) {
    const {attributes,index,groups,drawRange}=mesh.geometry, pos=attributes.position;
    const count=index?.count ?? pos.count;
    const parts=Array.isArray(mesh.material) ? groups : [{start:0,count,materialIndex:0}];
    const read=(p:Vector3,i:number)=>p.fromBufferAttribute(pos,index ? index.getX(i) : i).applyMatrix4(local);
    for (const group of parts) {
      const material=Array.isArray(mesh.material)?mesh.material[group.materialIndex??0]:mesh.material;
      if (!material?.visible) continue;
      // The Sprinter has separate glass, door, trim and cargo body draws.
      // Keep all of them as occluders but print only on the solid body.
      const cargoBody = id !== "review-sprinter-2006" || /^Carrosserie(?:[ _]5)?$/.test(mesh.name);
      const slot=cargoBody && material instanceof MeshStandardMaterial && !material.transparent && !material.alphaTest &&
        material.opacity===1 && !("transmission" in material && material.transmission) && !protectedPart.test(mesh.name+" "+material.name)
        ? surfaces.push({mesh,local,material}) : 0;
      const end=Math.min(count,group.start+group.count,drawRange.start+drawRange.count);
      for(let i=Math.max(group.start,drawRange.start);i+2<end;i+=3){
        read(a,i);read(b,i+1);read(c,i+2);
        const x0=Math.max(0,Math.ceil((Math.min(a.z,b.z,c.z)-bounds.min.z)/pitch-.5));
        const x1=Math.min(cols-1,Math.floor((Math.max(a.z,b.z,c.z)-bounds.min.z)/pitch-.5));
        if(x1<x0)continue;
        const y0=Math.max(0,Math.ceil((Math.min(a.y,b.y,c.y)-bounds.min.y)/pitch-.5));
        const y1=Math.min(rows-1,Math.floor((Math.max(a.y,b.y,c.y)-bounds.min.y)/pitch-.5));
        if(y1<y0)continue;
        ab.subVectors(b,a);ac.subVectors(c,a);
        const det=ab.z*ac.y-ab.y*ac.z;
        if(Math.abs(det)<1e-9)continue;
        const flat=Math.max(a.x,b.x,c.x)-Math.min(a.x,b.x,c.x)<.06;
        for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
          const z=bounds.min.z+(x+.5)*pitch-a.z,h=bounds.min.y+(y+.5)*pitch-a.y;
          const u=(z*ac.y-h*ac.z)/det,v=(h*ab.z-z*ab.y)/det;
          if(u< -1e-6||v< -1e-6||u+v>1.000001)continue;
          const coordinate=a.x+u*ab.x+v*ac.x-mid.x;
          const {depth,keys}=grids[coordinate>0?0:1], k=y*cols+x,d=Math.abs(coordinate);
          if(d<=depth[k])continue;
          depth[k]=d;
          keys[k]=flat && slot && d>size.x*.26 && (y+.5)*pitch>size.y*.18
            ? slot*256+Math.round(d/.04) : 0;
        }
      }
    }
  }
  const panels:WorkPanel[]=[];
  for(const {side,keys,depth} of grids){
    let best:WorkPanel|undefined,score=0;
    const heights=new Int32Array(cols);
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
      const k=y*cols+x,key=keys[k];
      heights[x]=key && keys[k-cols]===key ? heights[x]+1 : 1;
      if(!key || heights[x]<6)continue;
      let h=heights[x];
      for(let l=x;l>=0 && keys[y*cols+l]===key;l--){
        h=Math.min(h,heights[l]);
        if(h<6)break;
        const w=x-l+1;
        if(w<7)continue;
        const value=Math.min(w,2.1*h)*Math.min(h,w);
        // Once artwork reaches its aspect limit, keep expanding through
        // empty space so the center follows the entire uninterrupted panel.
        if(value<score || (value===score && best && (w-2)*pitch<=best.width))continue;
        score=value;
        best={...surfaces[Math.floor(key/256)-1],side,width:(w-2)*pitch,height:(h-2)*pitch,
          center:new Vector3(mid.x+side*depth[k],bounds.min.y+(y+1-h/2)*pitch,bounds.min.z+(x+l+1)*pitch/2)};
      }
    }
    if(best)panels.push(best);
  }
  return panels;
}
