import { BufferGeometry } from "three";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { assetUrl } from "../../assets/runtimeAssets.ts";

// The LFS source is 99ae1923fec9…9972. TrafficLights_016 (rounded
// nameplate) and TrafficLights_017 (short pole) are adjacent Draco views.
// Never pull the 90 MB source scene into a driving session.
export const downtownSource="/models/world/props/DowntownObj_Props.glb";
const start=2139928, end=2145991;
const digest="9b05e02755093298e41d9d52c7ffef139a302074982a2a0be2d7718a4b428245";
export async function signBuffers(request=fetch) {
  const response=await request(assetUrl(downtownSource),{
    credentials:"same-origin",headers:{Range:`bytes=${start}-${end}`},
  });
  if(response.status!==206 || response.headers.get("Content-Range")!==`bytes ${start}-${end}/90585184`){
    await response.body?.cancel();
    throw Error("Downtown sign range unavailable");
  }
  const data=await response.arrayBuffer();
  if(data.byteLength!==end-start+1)throw Error("Incomplete Downtown sign kit");
  if(globalThis.crypto?.subtle){
    const hash=await crypto.subtle.digest("SHA-256",data);
    if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("")!==digest)
      throw Error("Unexpected Downtown sign revision");
  }
  return [data.slice(0,771),data.slice(772)];
}

export function fitSignMesh(mesh:BufferGeometry,blade:boolean) {
  // Strip the source city offset before turning Z-up into the GLB world frame.
  mesh.center().rotateX(Math.PI/2);
  if(blade)mesh.rotateY(Math.PI/2);
  mesh.computeBoundingBox();
  const {min,max}=mesh.boundingBox!;
  const x=max.x-min.x,y=max.y-min.y,z=max.z-min.z;
  if(!(blade?x/y>2.8 && x/y<3 && z/x<.02:y/x>17 && y/x<18 && z/x<1.02))
    throw Error("Invalid Downtown sign dimensions");
  mesh.scale(1/x,1/y,1/z);
  if(!blade)mesh.translate(0,.5,0);
  return mesh;
}

async function loadKit() {
  const data=await signBuffers();
  const loader=new DRACOLoader().setDecoderPath("/draco/").setWorkerLimit(1);
  try{
    const [blade,post]=await Promise.all(data.map(buffer=>
      new Promise<BufferGeometry>((resolve,reject)=>loader.parse(buffer,resolve,reject))));
    return {blade:fitSignMesh(blade,true),post:fitSignMesh(post,false)};
  }finally{loader.dispose();}
}

// Shared by streamed tiles. Cache only these two small, immutable meshes.
let pending:ReturnType<typeof loadKit>|undefined;
export function downtownSigns(){
  return pending??=loadKit().catch(error=>{pending=undefined;throw error;});
}
