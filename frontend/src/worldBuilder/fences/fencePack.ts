import { Unzip, UnzipInflate } from "fflate";
import { Box3, BufferGeometry, Float32BufferAttribute, Mesh, Vector3 } from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { fenceShapes } from "./catalog.ts";

export type FenceSource = {obj:string; atlas:Blob; slots:string[]};
const tile=384;
const textureName=(name:string)=>name.replace("highway_fence_01_04","highway_fence_01_01")
  .replace("fence_rounded_attach_B_01","fence_rounded_attach_A_01");
const textures = [
  "highway_fence_01_01","highway_fence_01_pole_01","highway_fence_01_pole_02","highway_fence_01_pole_03",
  "fence_A_bended_01","fence_B_bended_01","fence_A_rounded_01","fence_B_rounded_01",
  "highway_fence_end_01","fence_attach_01","fence_rounded_attach_A_01",
];

// Read the two ZIP layers incrementally. Skip FBX, alternate materials and unused PBR maps.
export async function extractFenceKit(blob:Blob) {
  if (!blob.size || blob.size>220*1024*1024) throw Error("Choose the original Road Fence Kit ZIP.");
  const images=new Map<string,Blob>();
  let obj="", nested=false, budget=112*1024*1024;
  const zip=(inside:boolean):Unzip=>{
    const stream=new Unzip(entry=>{
      const name=entry.name.split(/[\\/]/).at(-1)!;
      const pbr=!inside && name==="PBR.zip", model=!inside && name==="Road_Highway_Fence.obj";
      const key=inside && textures.find(t=>name===t+"_BaseColor.jpg");
      if (!pbr && !model && !key) return;
      if (pbr && nested) throw Error("Duplicate material archive.");
      if (pbr) nested=true;
      const child=pbr ? zip(true) : null;
      const chunks:Uint8Array<ArrayBuffer>[]=[];
      let length=0;
      entry.ondata=(error,data,last)=>{
        if (error) throw error;
        length+=data.length;
        if ((budget-=data.length)<0 || length>(pbr?86:model?3:12)*1024*1024)
          throw Error("Unexpected fence asset size.");
        if (child) { child.push(data,last); return; }
        chunks.push(new Uint8Array(data));
        if (!last) return;
        if (model) {
          const bytes=new Uint8Array(length);
          let offset=0;
          for (const part of chunks) { bytes.set(part,offset); offset+=part.length; }
          obj=new TextDecoder().decode(bytes);
        } else if (key) images.set(key,new Blob(chunks,{type:"image/jpeg"}));
      };
      entry.start();
    });
    stream.register(UnzipInflate);
    return stream;
  };
  const input=zip(false);
  for (let offset=0;offset<blob.size;offset+=512*1024) {
    const end=offset+512*1024;
    input.push(new Uint8Array(await blob.slice(offset,end).arrayBuffer()),end>=blob.size);
  }
  if (!obj || images.size!==textures.length) throw Error("Select road-fence-kit.zip with its OBJ and PBR.zip inside.");
  return {obj,images};
}

export async function prepareFenceKit(file:Blob):Promise<FenceSource> {
  const {obj,images}=await extractFenceKit(file);
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=tile*4;
  const ctx=canvas.getContext("2d");
  if (!ctx) throw Error("Texture preparation is unavailable.");
  for(const [i,name] of textures.entries()) {
    const url=URL.createObjectURL(images.get(name)!);
    try {
      const image=new Image();
      image.src=url;
      await image.decode();
      ctx.drawImage(image,(i%4)*tile,Math.floor(i/4)*tile,tile,tile);
    } finally { URL.revokeObjectURL(url); }
  }
  const atlas=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Cannot encode steel texture.")),"image/jpeg",.9));
  return {obj,atlas,slots:textures};
}

export function fitFences({obj,slots}:Pick<FenceSource,"obj"|"slots">) {
  // OBJLoader parses geometry only. Never resolve external material references.
  const scene=new OBJLoader().parse(obj);
  const shapes=new Map<string,BufferGeometry>();
  for (const [id,beam,start] of fenceShapes) {
    const names=[String(beam)];
    if (start!==null) for(let n=start;n<start+3;n++) names.push("pole_"+String(n).padStart(2,"0"));
    const meshes=names.map(name=>{
      const mesh=scene.getObjectByName(name);
      if (!(mesh instanceof Mesh) || Array.isArray(mesh.material)) throw Error("Missing mesh "+name);
      return mesh;
    });
    const bounds=new Box3();
    for (const mesh of meshes) bounds.expandByObject(mesh);
    const center=bounds.getCenter(new Vector3()), size=bounds.getSize(new Vector3());
    const bar=new Box3().setFromObject(meshes[0]);
    const positions:number[]=[], uvs:number[]=[];
    for (const mesh of meshes) {
      const index=slots.indexOf(textureName(mesh.material.name));
      const {position:p,uv}=mesh.geometry.attributes;
      if (index<0 || !uv || !p || !p.count || p.count%3 || p.count>15000) throw Error("Invalid fence mesh.");
      for(let i=0;i<p.count;i++) {
        const y=p.getY(i), foot=bar.min.y;
        // Match the saved impact band while keeping post feet on the road.
        positions.push((p.getX(i)-center.x)/size.x,
          y<foot ? .495*y/foot : .495+.37*(y-foot)/(bar.max.y-foot),
          (p.getZ(i)-center.z)/size.z);
        uvs.push((index%4+uv.getX(i))/4,1-(Math.floor(index/4)+1-uv.getY(i))/4);
      }
    }
    if (!positions.every(v=>Math.abs(v)<=1) || !uvs.every(v=>v>=0 && v<=1)) throw Error("Invalid fence coordinates.");
    const geo=new BufferGeometry();
    geo.setAttribute("position",new Float32BufferAttribute(positions,3));
    geo.setAttribute("uv",new Float32BufferAttribute(uvs,2));
    geo.computeVertexNormals();
    shapes.set(id,geo);
  }
  return shapes;
}
