import { DataTexture, RepeatWrapping, LinearFilter, DoubleSide, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, type Material } from 'three';

// The A80 uses the same grey placeholder on all of its optical covers.
export function archiveLens(slot:string, part:string){
  return slot==='wigeon_glass' && /headlightglass|^bumper_f|^tail_lights|^body002_1$|^bumper_r/.test(part);
}

export function clearLamp(m:Material){
  if(!(m instanceof MeshStandardMaterial)) return;
  m.color.set('#dae9f1');
  m.transparent=true;
  m.opacity=.14;
  m.alphaTest=0;
  m.depthWrite=false;
  m.roughness=.09;
  m.metalness=0;
  m.side=DoubleSide;
  m.forceSinglePass=true;
  if(m instanceof MeshPhysicalMaterial) m.transmission=0;
}

// The lamp cover is independent of the reflector, emitter and cabin tint.
export function frontCover(model:string,m:Material,part:string){
  if(!(m instanceof MeshStandardMaterial) || m.map || m.alphaMap || m.alphaTest ||
    /rear|tail|amber|red|signal|marker|brake|indicator|bulb|housing|reflector/i.test(m.name+" "+part))return false;
  if((model==="landcruiser"||model==="fortuner") && m.name==="lamp_glass")return true;
  if(model==="sierra" && m.name==="glass_clear")return true;
  return /^(?:head[ _.-]?(?:lamp|light)s?[ _.-]?(?:cover|glass|lens)|(?:glass|lens)[ _.-]?headlights?)(?:[._-]\d+)?$/i.test(m.name);
}

let brushed:DataTexture|undefined;
function brushedAlloy(){
  if(brushed)return brushed;
  const bytes=new Uint8Array(64*64*4);
  for(let i=0;i<4096;i++){
    const grain=192+((i*17+(i>>6)*31)%61);
    bytes.set([255,grain,255,255],4*i);
  }
  brushed=new DataTexture(bytes,64,64);
  brushed.wrapS=brushed.wrapT=RepeatWrapping;
  brushed.magFilter=brushed.minFilter=LinearFilter;
  brushed.needsUpdate=true;
  return brushed;
}
export function finishBareRim(m:Material){
  if(!(m instanceof MeshStandardMaterial)||m.map||m.roughnessMap||m.metalnessMap||m.normalMap||
     !/^(?:rim|alloy)(?:[_. -]?(?:face|mat|metal|material))?(?:[_.-]\d+)?$/i.test(m.name))return;
  m.roughnessMap=brushedAlloy();
  m.metalness=.78;
  m.roughness=.36;
}

// Only neutral, untextured export defaults. Whitewall markings, paint,
// polished chrome, steering wheels and existing color maps stay authored.
export function missingWheelFinish(m:Material,part:string){
  if(!(m instanceof MeshStandardMaterial || m instanceof MeshBasicMaterial) ||
    m.map || m.vertexColors || m.alphaTest || m.alphaMap) return;
  const {r,g,b}=m.color;
  if(Math.abs(r-g)>.001 || Math.abs(g-b)>.001 ||
    (Math.abs(r-.8)>.001 && Math.abs(r-1)>.001)) return;
  const name=m.name+' '+part;
  if(/steer|interior|whitewall|letter|logo|decal|badge|spare.cover|stripe|paint|chrome|trim|brake|caliper|glass/i.test(name))return;
  if(/(?:^|[\s_.:-])(?:tire|tyre)(?:rubber|material|tread)?(?:$|[\s_.:\d-])/i.test(name))return 'rubber';
  if(/(?:^|[\s_.:-])(?:rims?|alloy)(?:face|material)?(?:$|[\s_.:\d-])/i.test(name))return 'alloy';
}

export function finishWheel(m:Material,role:'rubber'|'alloy'){
  if(!(m instanceof MeshStandardMaterial || m instanceof MeshBasicMaterial))return;
  const rubber=role==='rubber';
  m.color.set(rubber?'#1d2023':'#a6afb9');
  m.transparent=false;
  m.opacity=1;
  m.depthWrite=true;
  if(m instanceof MeshStandardMaterial){
    if(!rubber && !m.roughnessMap && !m.normalMap)m.roughnessMap=brushedAlloy();
    m.roughness=rubber?.88:.32;
    m.metalness=rubber?0:.78;
    if(m instanceof MeshPhysicalMaterial)m.transmission=0;
  }
}
