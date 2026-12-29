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
  return {exterior:exteriorReport(doc),materials:used.size,maps:maps.size,images:images.size,plain:plain.size,
    unassigned,whiteSlots:[...defaults],missingUV:[...missingUV],problems:[...problems]};
}

// Slot IDs and review flags only. No images, geometry or base64 in reports.
// Count assignments, not meshes. Keep unnamed/mixed atlas work visible.
export function exteriorReport(doc) {
  const tags = {
    head: /(?:head|front)[ _.-]?(?:lamp|light)/i,
    tail: /(?:tail|rear|brake|stop)[ _.-]?(?:lamp|light)/i,
    reflector: /reflector|catadiopt|retro.?reflect/i,
    window: /wind.?screen|wind.?shield|window|quarter.?glass|rear.?glass|side.?glass|vitre/i,
    mirror: /mirro?r|rearview/i,
    hood: /hood|bonnet/i,
    insert: /louv[er]+|vent|scoop|slat|mesh.?grate/i,
    opening: /duct|air.?in|intake|grill|outlet|inlet|diffuser|extractor/i,
    exhaust: /exhaust|muffler|tail.?pipe|cat.?back|silencer/i,
    nitrous: /nitro(?:us)?|(?:^|[^a-z])(?:nos|n2o)(?:$|[^a-z])|bottle/i,
    tire: /(?:^|[^a-z])(?:tire|tyre|rubber)/i,
    rim: /rim(?:s|material)?(?:[^a-z]|$)|alloy|wheel.?face|spoke/i,
    wheel: /wheel|disk|hub/i,
    plate: /(?:manufacturer|licen[cs]e|registration|number|lisence)[ _.-]?plate|(?:^|[ _.:-])plate(?:$|[ ._-])/i,
    badge: /emblem|badge|logo|crest|name.?plate|wordmark|sponsor|insignia/i,
    prop: /roll.?cage|harness|strut.?bar|gauge.?pod|fire.?extinguisher|spare.?wheel|window.?net/i,
  };
  const parts = Object.fromEntries(Object.keys(tags).map(k=>[k,[]]));
  const review = new Set();
  const blockers = [];
  for (const [i,node] of (doc.nodes ?? []).entries()) {
    const mesh = doc.meshes?.[node.mesh];
    if (!mesh) continue;
    for (const [j,p] of (mesh.primitives ?? []).entries()) {
      const m = doc.materials?.[p.material] ?? {};
      const label = [node.name,mesh.name,m.name].filter(Boolean).join(" ");
      const id = [i,j,p.material ?? -1];
      for (const [key,re] of Object.entries(tags)) if (re.test(label)) parts[key].push(id);
      const pbr=m.pbrMetallicRoughness ?? {};
      const rgb=(pbr.baseColorFactor ?? [1,1,1,1]).slice(0,3);
      const wheel = (tags.rim.test(label)||tags.tire.test(label)||tags.wheel.test(label)) &&
        !/steer|brake|caliper|calliper|disc|whitewall|letter|decal|badge|logo|blur|interior|trim|cover/i.test(label);
      if (wheel && !pbr.baseColorTexture && p.attributes?.COLOR_0===undefined &&
          Math.max(...rgb)-Math.min(...rgb)<.001 && (Math.abs(rgb[0]-.8)<.001 || rgb[0]>.998))
        review.add("uncolored rolling surface candidate "+id.join("/"));
      if (tags.plate.test(label))review.add("verify standard plate, backing and clearance");
      if (tags.badge.test(label))review.add("review original badge or shared texture");
      const opaque = (m.alphaMode ?? "OPAQUE") === "OPAQUE" &&
        !(m.extensions?.KHR_materials_transmission?.transmissionFactor > 0);
      if (!opaque && m.alphaMode!=="MASK" && (wheel || /paint|body|chassis|bonnet|panel|_details_(?:mat|ext|int|disk)/i.test(m.name??"")) &&
          !/alpha|grid|vent|grill|light|lamp|decal|glass|window|lens|badge|livery|stripe/i.test(m.name??""))
        review.add("possible see-through solid "+id.join("/"));
      if (opaque && /glass|lens|cover|window|windscreen|windshield/i.test(label) &&
          !/rim|seal|trim|frame|surround|wiper|mirror|bulb|housing|reflector|decal/i.test(label) &&
          (tags.head.test(label)||tags.tail.test(label)||tags.window.test(label)))
        review.add("opaque optical candidate " + id.join("/"));
      if (opaque && (tags.insert.test(label)||tags.opening.test(label)) &&
          /mask|cut.?out|alpha(?!bet)|perforat/i.test(label) && !/noalpha/i.test(label))
        review.add("possibly filled cutout " + id.join("/"));
      if (/hood|bonnet/i.test(label) && /cut.?out|aperture|hole|vent.?opening/i.test(label)) blockers.push(id);
      if (tags.mirror.test(label) && /glass|face/i.test(label) &&
          ((m.pbrMetallicRoughness?.roughnessFactor ?? 1) > .45 || !opaque))
        review.add("check mirror finish " + id.join("/"));
      if (tags.reflector.test(label)) review.add("beam on/off and housing check");
      if (tags.nitrous.test(label)) review.add("verify bottle mounts, seat conflicts and restoration");
    }
  }
  if (blockers.length && !parts.insert.some(id=>!blockers.includes(id)))
    review.add("hood opening without separately named insert");
  if (parts.exhaust.length) review.add("trace exhaust outside cabin and rear glazing");
  if (parts.prop.length || parts.nitrous.length) review.add("driver sightlines and removable equipment");
  return {parts, unclassified:Object.keys(tags).filter(k=>!parts[k].length), review:[...review],
    status:"needs visual inspection"};
}
