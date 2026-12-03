import { inflateSync } from "fflate";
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

// The supplier stores an uncompressed nested ZIP with trailing size descriptors.
// Look up the authoritative member offsets in each ZIP directory. Scanning the
// stream for signatures would mistake the nested directory for the outer one.
async function members(blob:Blob) {
  const view=async(start:number,length:number)=>{
    if (start<0 || start+length>blob.size) throw Error("Incomplete road fence archive.");
    return new DataView(await blob.slice(start,start+length).arrayBuffer());
  };
  const length=Math.min(65557,blob.size),tail=await view(blob.size-length,length);
  let end=length-22;
  while(end>=0 && (tail.getUint32(end,true)!==0x06054b50 || end+22+tail.getUint16(end+20,true)!==length)) end--;
  if(end<0) throw Error("Choose an intact ZIP file.");
  const size=tail.getUint32(end+12,true), count=tail.getUint16(end+10,true);
  if (size>1024*1024 || count>1024) throw Error("Unexpected ZIP directory size.");
  const dir=await view(tail.getUint32(end+16,true),size);
  const entries=new Map<string,()=>Promise<Blob>>();
  for(let n=0,i=0;n<count;n++) {
    if (dir.getUint32(i,true)!==0x02014b50) throw Error("Invalid ZIP directory.");
    const method=dir.getUint16(i+10,true), packed=dir.getUint32(i+20,true),bytes=dir.getUint32(i+24,true);
    const nameSize=dir.getUint16(i+28,true),offset=dir.getUint32(i+42,true);
    const name=new TextDecoder().decode(new Uint8Array(dir.buffer,i+46,nameSize)).split(/[\\/]/).at(-1)!;
    i+=46+nameSize+dir.getUint16(i+30,true)+dir.getUint16(i+32,true);
    if(!name) continue;
    if(entries.has(name)) throw Error("Duplicate ZIP entry.");
    entries.set(name,async()=>{
      const limit=(name==="PBR.zip"?86:name.endsWith(".obj")?3:12)*1024*1024;
      if (bytes>limit || packed>limit) throw Error("Unexpected fence asset size.");
      const local=await view(offset,30);
      if (local.getUint32(0,true)!==0x04034b50) throw Error("Invalid ZIP entry.");
      const start=offset+30+local.getUint16(26,true)+local.getUint16(28,true);
      const data=blob.slice(start,start+packed);
      if (data.size!==packed) throw Error("Incomplete ZIP entry.");
      if (method===0 && packed===bytes) return data;
      if (method!==8) throw Error("Unsupported fence archive compression.");
      const out=inflateSync(new Uint8Array(await data.arrayBuffer()),{out:new Uint8Array(bytes)});
      if (out.byteLength!==bytes) throw Error("Incomplete fence asset.");
      return new Blob([new Uint8Array(out)]);
    });
  }
  return async (name:string)=>{
    const read=entries.get(name);
    if (!read) throw Error("Select road-fence-kit.zip with its OBJ and PBR.zip inside.");
    return read();
  };
}

export async function extractFenceKit(blob:Blob) {
  if (!blob.size || blob.size>220*1024*1024) throw Error("Choose the original Road Fence Kit ZIP.");
  const outer=await members(blob);
  const obj=await (await outer("Road_Highway_Fence.obj")).text();
  const inner=await members(await outer("PBR.zip"));
  const images=new Map<string,Blob>();
  for(const key of textures) {
    const jpeg=await inner(key+"_BaseColor.jpg");
    images.set(key,jpeg.slice(0,jpeg.size,"image/jpeg"));
  }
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
