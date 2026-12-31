// Inspect actual mesh references, including packed and extension maps.
// A plain material can be intentional. Keep it separate from broken links.
export function textureReport(bytes) {
  if(bytes.toString("ascii",0,4)!=="glTF" || bytes.readUInt32LE(4)!==2 ||
    bytes.readUInt32LE(8)!==bytes.length || bytes.toString("ascii",16,20)!=="JSON")
    throw Error("Invalid road GLB");
  const end=20+bytes.readUInt32LE(12);
  const doc=JSON.parse(bytes.toString("utf8",20,end));
  const binary=bytes.toString("ascii",end+4,end+8)==="BIN\0" ?
    Math.min(bytes.readUInt32LE(end),bytes.length-end-8) : 0;
  const problems=new Set(), used=new Set(), images=new Set(), maps=new Set();
  const defaults=new Set(), plain=new Set(), missingUV=new Set();
  let unassigned=0;
  function inspect(info,attributes,slot) {
    for(const [key,v] of Object.entries(info)){
      if(!v || typeof v!=="object" || key==="extras") continue;
      if(!/Texture$/.test(key)){inspect(v,attributes,slot);continue;}
      const uv=v.extensions?.KHR_texture_transform?.texCoord ?? v.texCoord ?? 0;
      if(attributes["TEXCOORD_"+uv]===undefined) missingUV.add(slot+":"+uv);
      const t=doc.textures?.[v.index];
      if(!t){problems.add("Missing texture "+v.index);continue;}
      maps.add(v.index);
      const refs=[t.source,t.extensions?.KHR_texture_basisu?.source,
        t.extensions?.EXT_texture_webp?.source,t.extensions?.EXT_texture_avif?.source]
        .filter(x=>x!==undefined);
      if(!refs.length)problems.add("No image for texture "+v.index);
      for(const index of refs){
        if(images.has(index))continue;
        images.add(index);
        const image=doc.images?.[index];
        if(!image){problems.add("Missing image "+index);continue;}
        if(image.uri?.startsWith("data:image/") && image.uri.split(",")[1]?.length)continue;
        const view=doc.bufferViews?.[image.bufferView];
        const start=view?.byteOffset??0;
        if(!view || view.buffer!==0 || start<0 || !(view.byteLength>0) ||
          start+view.byteLength>binary) problems.add("Missing embedded image data "+index);
      }
    }
  }
  for(const mesh of doc.meshes??[])for(const p of mesh.primitives){
    const slot=p.material;
    if(slot===undefined){unassigned++;continue;}
    const material=doc.materials?.[slot];
    if(!material){problems.add("Missing material "+slot);continue;}
    used.add(slot);
    inspect(material,p.attributes,slot);
    const base=material.pbrMetallicRoughness;
    if(!base?.baseColorTexture && p.attributes.COLOR_0===undefined &&
       !material.extensions?.KHR_materials_pbrSpecularGlossiness?.diffuseTexture){
      plain.add(slot);
      const color=base?.baseColorFactor??[1,1,1,1];
      if(color.slice(0,3).every(x=>x>=.97) && color[3]===1 && !material.normalTexture &&
        !base?.metallicRoughnessTexture && !material.emissiveTexture && !material.extensions?.KHR_materials_transmission)
        defaults.add(slot);
    }
  }
  return {materials:used.size,maps:maps.size,images:images.size,plain:plain.size,
    unassigned,whiteSlots:[...defaults],missingUV:[...missingUV],problems:[...problems]};
}
