import { DoubleSide, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, type Material } from 'three';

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
  if(/(?:^|[\s_.:-])(?:rim|alloy)(?:face|material)?(?:$|[\s_.:\d-])/i.test(name))return 'alloy';
}

export function finishWheel(m:Material,role:'rubber'|'alloy'){
  if(!(m instanceof MeshStandardMaterial || m instanceof MeshBasicMaterial))return;
  const rubber=role==='rubber';
  m.color.set(rubber?'#1d2023':'#a6afb9');
  m.transparent=false;
  m.opacity=1;
  m.depthWrite=true;
  if(m instanceof MeshStandardMaterial){
    m.roughness=rubber?.88:.32;
    m.metalness=rubber?0:.78;
    if(m instanceof MeshPhysicalMaterial)m.transmission=0;
  }
}
