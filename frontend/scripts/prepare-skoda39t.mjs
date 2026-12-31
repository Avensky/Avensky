// Private offline fit. Keep both the source and output outside the public checkout.
import {createHash} from "node:crypto";
import {readFile,writeFile} from "node:fs/promises";
import {NodeIO,getBounds} from "@gltf-transform/core";
import {joinPrimitives,reorder,prune,simplify,transformMesh,weld} from "@gltf-transform/functions";
import {MeshoptEncoder,MeshoptSimplifier} from "meshoptimizer";
import sharp from "sharp";

const [, ,source,target]=process.argv;
if(!source||!target||source===target)throw Error("Pass the original Skoda39T.glb and a new private output path");
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
const raw=await readFile(source);
if(digest(raw)!=="1abf61a7dc1ce47cc2f003fe93573912b7c5e8e67b12cd6d1af5a8cd65942958")throw Error("Unreviewed tram source");
const io=new NodeIO(),doc=await io.readBinary(raw),root=doc.getRoot();
const scene=root.listScenes()[0],tram=scene.listChildren()[0];
const count=()=>root.listMeshes().flatMap(m=>m.listPrimitives()).reduce((sum,p)=>sum+p.getIndices().getCount()/3,0);
console.log("Source",count(),getBounds(scene));
for(const section of tram.listChildren()){
  const name=section.getName()==="BACK_SECTION"?"Rear":"Front",groups=new Map();
  section.traverse(n=>{
    const mesh=n.getMesh();
    if(!mesh)return;
    if(mesh.listParents().filter(parent=>parent.propertyType==="Node").length!==1)throw Error("Shared mesh");
    transformMesh(mesh,n.getWorldMatrix());
    for(const p of mesh.listPrimitives()){
      const mat=p.getMaterial();
      if(!groups.has(mat))groups.set(mat,[]);
      groups.get(mat).push(p);
    }
  });
  const mesh=doc.createMesh(name);
  for(const ps of groups.values())mesh.addPrimitive(joinPrimitives(ps));
  scene.addChild(doc.createNode(name).setMesh(mesh));
}
const original=[];
tram.traverse(n=>original.push(n));
for(const n of original)n.dispose();
await doc.transform(prune({keepSolidTextures:true}),weld());
if(root.listMeshes().length!==2)throw Error("Unexpected section count "+root.listMeshes().length);
await Promise.all([MeshoptSimplifier.ready,MeshoptEncoder.ready]);
await doc.transform(simplify({simplifier:MeshoptSimplifier,ratio:.14,error:.0025}));
for(const mat of root.listMaterials()){
  const name=mat.getName(),paint=name==="BluePaint";
  const map=mat.getBaseColorTexture();
  if(!map)throw Error("Expected a material texture on "+name);
  const texture=sharp(map.getImage()).resize(paint||name==="Decals"?1024:256);
  if(paint){
    // The paint atlas also contains unpainted white trim. Bake only cyan
    // texels and preserve the original subtle variation in the finish.
    const {data,info}=await texture.removeAlpha().toColourspace("srgb").raw().toBuffer({resolveWithObject:true});
    for(let i=0;i<data.length;i+=3){
      const r=data[i],g=data[i+1],b=data[i+2];
      const mask=Math.min(1,Math.max(0,(Math.min(g,b)-r-8)/85));
      for(const [j,value] of [201,28,41].entries())
        data[i+j]=Math.min(255,Math.round(data[i+j]*(1-mask)+mask*value*b/211));
    }
    map.setImage(await sharp(data,{raw:info}).png().toBuffer());
    mat.setName("TrolleyPaint");
  }else map.setImage(await texture.png().toBuffer());
  mat.setNormalTexture(null).setMetallicRoughnessTexture(null).setMetallicFactor(name==="Chrome"?.85:paint?.22:.04)
    .setRoughnessFactor(paint?.32:name==="Glass"?.18:.65);
  if(mat.getEmissiveTexture())mat.getEmissiveTexture().setImage(await sharp(mat.getEmissiveTexture().getImage()).resize(128).png().toBuffer());
}
await doc.transform(prune(),reorder({encoder:MeshoptEncoder,target:"performance"}));
console.log("Fitted",count(),getBounds(scene));
const bytes=await io.writeBinary(doc);
await writeFile(target,bytes);
console.log(JSON.stringify({url:"/models/staging-evaluation/vehicles/transit/skoda39t.glb",sha256:digest(bytes),size:bytes.length,family:"Vehicles",label:"Škoda 39T · articulated trolley"}));
