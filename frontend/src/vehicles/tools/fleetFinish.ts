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
  // This export shares one opaque metallic atlas slot across four lamp
  // covers. Preserve its UVs and keep it separate from the two cabin slots.
  if(model==="review-model-3-standard-source" && m.name==="AL_MATERIAL_00010")
    return m instanceof MeshStandardMaterial && !!m.map && m.metalness===1 && m.roughness===0;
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
// Object coordinates keep the brushed finish on UV-less alloy imports.
export function machineAlloy(m:MeshStandardMaterial){
  const previous=m.onBeforeCompile;
  const key=m.customProgramCacheKey();
  m.customProgramCacheKey=()=>key+"-turned-alloy";
  m.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.vertexShader="varying vec3 alloyPosition;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n alloyPosition=position;");
    shader.fragmentShader="varying vec3 alloyPosition;\n"+shader.fragmentShader.replace("#include <lights_physical_fragment>",`
      float brushing=dot(alloyPosition,vec3(51.,1060.,83.));
      float lines=cos(brushing)*(1.-smoothstep(1.,3.,fwidth(brushing)));
      float edge=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
      vec3 reflected=reflect(-normalize(vViewPosition),normal);
      float stripe=1.-smoothstep(.018,.19,abs(reflected.y-.43));
      diffuseColor.rgb*=.84+.12*lines+.14*edge;
      totalEmissiveRadiance+=vec3(.13,.15,.17)*stripe;
      roughnessFactor=clamp(roughnessFactor+.055*lines,.19,.52);
      totalEmissiveRadiance+=diffuseColor.rgb*(.09+.32*edge*edge);
      #include <lights_physical_fragment>
    `);
  };
}
export function finishBareRim(m:Material){
  if(!(m instanceof MeshStandardMaterial)||m.map||m.roughnessMap||m.metalnessMap||m.normalMap||
     !/^(?:rim|alloy)(?:[_. -]?(?:face|mat|metal|material))?(?:[_.-]\d+)?$/i.test(m.name))return;
  machineAlloy(m);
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
  m.color.set(rubber?'#1d2023':'#8996a4');
  m.transparent=false;
  m.opacity=1;
  m.depthWrite=true;
  if(m instanceof MeshStandardMaterial){
    if(!rubber && !m.roughnessMap && !m.normalMap){machineAlloy(m);m.roughnessMap=brushedAlloy();}
    m.roughness=rubber?.88:.32;
    m.metalness=rubber?0:.78;
    if(m instanceof MeshPhysicalMaterial)m.transmission=0;
  }
}
