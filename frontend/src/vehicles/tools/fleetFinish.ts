import { DoubleSide, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, type Material } from 'three';
import { applyFleetSurface, FLEET_SURFACES, sharedFleetRoughness } from './fleetMaterialLibrary.ts';

// The A80 uses the same grey placeholder on all of its optical covers.
export function archiveLens(slot:string, part:string){
  return slot==='wigeon_glass' && /headlightglass|^bumper_f|^tail_lights|^body002_1$|^bumper_r/.test(part);
}

export const CLEAR_LAMP_OPACITY = .14;

export function clearLamp(m:Material){
  if(!(m instanceof MeshStandardMaterial)) return;
  applyFleetSurface(m, 'lamp-clear');
  m.transparent=true;
  m.opacity=CLEAR_LAMP_OPACITY;
  m.alphaTest=0;
  m.depthWrite=false;
  m.side=DoubleSide;
  m.forceSinglePass=true;
  if(m instanceof MeshPhysicalMaterial) m.transmission=0;
}

// A material name can identify a cover in a multi-slot mesh. A mesh name
// alone can identify it only on a single, explicitly optical material.
const frontLensName = /^(?:head[ _.-]?(?:lamp|light)s?[ _.-]?(?:covers?|glass|lens(?:es)?)|(?:glass|lens(?:es)?)[ _.-]?headlights?)(?:[ _.-](?:left|right|l|r))?(?:[._-]\d+)?$/i;
const coverSlot = /^(?:glass|glass_clear|lamp[ _.-]?(?:glass|covers?)|lens(?:es)?)(?:[._-]\d+)?$/i;

export function frontCover(model:string, m:Material, part:string, single = true) {
  // This export shares one opaque metallic atlas slot across four lamp
  // covers. Preserve its UVs and keep it separate from the two cabin slots.
  if(model==="review-model-3-standard-source" && m.name==="AL_MATERIAL_00010")
    return m instanceof MeshStandardMaterial && !!m.map && m.metalness===1 && m.roughness===0;
  if(!(m instanceof MeshStandardMaterial) || m.map || m.alphaMap || m.alphaTest ||
    /rear|tail|amber|red|signal|marker|brake|indicator|bulb|housing|reflector/i.test(m.name+" "+part))return false;
  if (model === "brz") {
    return /^(?:head[ _.-]?(?:lamp|light)s?[ _.-]?(?:cover|glass|lens)|(?:glass|lens)[ _.-]?headlights?)(?:[._-]\d+)?$/i.test(m.name);
  }

  const fitted = ((model === "landcruiser" || model === "fortuner") && m.name === "lamp_glass") ||
    (model === "sierra" && m.name === "glass_clear");
  if (!fitted && !frontLensName.test(m.name) && !(single && frontLensName.test(part) && coverSlot.test(m.name))) return false;
  // Never bleach tinted prisms, cutouts, emitters or mixed vertex colors.
  if (m.vertexColors || m.emissiveMap || (m.emissiveIntensity > 0 && m.emissive.getHex() !== 0) ||
      m.userData.cabinWindow || (m.transparent && m.opacity <= CLEAR_LAMP_OPACITY) ||
      /orange|ambar|blue|mirror|surround|frame|bezel|trim|grille|window|windshield|windscreen/i.test(m.name+" "+part)) return false;
  const {r,g,b} = m.color;
  const peak = Math.max(r,g,b);
  return peak >= .03 && peak - Math.min(r,g,b) <= .04 * peak;
}

// Object coordinates keep the brushed finish on UV-less alloy imports.
export function machineAlloy(m:MeshStandardMaterial, mask?: { expression: string; scale: number; rubber?: string; regionAttribute?: boolean }){
  const standard = FLEET_SURFACES['rim-alloy'];
  const key=m.customProgramCacheKey();
  // Another model-specific finish may already have composed this shader.
  if (key.includes("-turned-alloy")) return;
  const previous=m.onBeforeCompile;
  m.customProgramCacheKey=()=>key+"-turned-alloy"+(mask ? "|masked:"+mask.expression+":"+mask.scale+":"+(mask.rubber??"")+":"+!!mask.regionAttribute : "");
  m.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.vertexShader=(mask?.regionAttribute ? "attribute vec2 wheelFinishRegion; varying vec2 wheelFinishMask;\n" : "")+"varying vec3 alloyPosition;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n alloyPosition=position;"+(mask?.regionAttribute ? "wheelFinishMask=wheelFinishRegion;" : ""));
    shader.fragmentShader=(mask?.regionAttribute ? "varying vec2 wheelFinishMask;\n" : "")+"varying vec3 alloyPosition;\n"+shader.fragmentShader.replace("#include <lights_physical_fragment>",`
      float brushing=dot(alloyPosition,vec3(51.,1060.,83.))${mask ? "*"+mask.scale.toFixed(8) : ""};
      float lines=cos(brushing)*(1.-smoothstep(1.,3.,fwidth(brushing)));
      float edge=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
      vec3 reflected=reflect(-normalize(vViewPosition),normal);
      float stripe=1.-smoothstep(.018,.19,abs(reflected.y-.43));
      ${mask ? `
      float alloyMask=clamp(${mask.expression},0.,1.);
      diffuseColor.rgb*=mix(1.,.84+.12*lines+.14*edge,alloyMask);
      totalEmissiveRadiance+=vec3(.13,.15,.17)*stripe*alloyMask;
      roughnessFactor=mix(roughnessFactor,clamp(${standard.roughness.toFixed(2)}+.055*lines,.19,.52),alloyMask);
      metalnessFactor=mix(metalnessFactor,${standard.metalness.toFixed(2)},alloyMask);
      totalEmissiveRadiance+=diffuseColor.rgb*(.09+.32*edge*edge)*alloyMask;
      ${mask.rubber ? `float rubberMask=clamp(${mask.rubber},0.,1.);
      roughnessFactor=mix(roughnessFactor,0.88,rubberMask);
      metalnessFactor=mix(metalnessFactor,0.,rubberMask);` : ""}
      ` : `
      diffuseColor.rgb*=.84+.12*lines+.14*edge;
      totalEmissiveRadiance+=vec3(.13,.15,.17)*stripe;
      roughnessFactor=clamp(roughnessFactor+.055*lines,.19,.52);
      totalEmissiveRadiance+=diffuseColor.rgb*(.09+.32*edge*edge);
      `}
      #include <lights_physical_fragment>
    `);
  };
}
/** Dark painted alloy needs readable reflections without lifting its pigment.
 * Opt in only for an identified rim face, never a tire or an authored chrome
 * cap. Keep the source texture/normal/roughness maps and UVs unchanged. */
export function finishDarkAlloy(m: MeshStandardMaterial) {
  applyFleetSurface(m, 'rim-dark-alloy', true);
  machineAlloy(m);
  m.needsUpdate = true;
}

/** The fleet's identified alloy faces retain their selected pigment and maps.
 * Never use this for a mixed tire/brake atlas or an explicit chrome finish. */
export function finishRegisteredAlloy(m: MeshStandardMaterial) {
  if (Math.max(m.color.r, m.color.g, m.color.b) < .10) {
    finishDarkAlloy(m);
  } else {
    applyFleetSurface(m, "rim-alloy", true);
    machineAlloy(m);
    m.needsUpdate = true;
  }
}

export function finishBareRim(m:Material){
  if(!(m instanceof MeshStandardMaterial)||m.map||m.roughnessMap||m.metalnessMap||m.normalMap||
     !/^(?:rim|alloy)(?:[_. -]?(?:face|mat|metal|material))?(?:[_.-]\d+)?$/i.test(m.name))return;
  const {r,g,b} = m.color;
  const peak = Math.max(r,g,b);
  // Existing bare-rim classifier already excludes mapped or mixed slots.
  // Use the dark profile only for neutral dark alloys, not vivid paint.
  if (peak < .10 && peak - Math.min(r,g,b) < .035) finishDarkAlloy(m);
  else {
    machineAlloy(m);
    applyFleetSurface(m, 'bare-rim', true);
  }
  m.roughnessMap=sharedFleetRoughness('brushed-alloy');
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
  applyFleetSurface(m, rubber ? 'tire-rubber' : 'rim-alloy');
  m.transparent=false;
  m.opacity=1;
  m.depthWrite=true;
  if(m instanceof MeshStandardMaterial){
    if(!rubber && !m.roughnessMap && !m.normalMap){machineAlloy(m);m.roughnessMap=sharedFleetRoughness('brushed-alloy');}
    if(m instanceof MeshPhysicalMaterial)m.transmission=0;
  }
}
