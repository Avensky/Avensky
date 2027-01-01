// Optical insert for the original Lightbody ’85. The unmodified glTF lens
// surfaces provide the aperture, normals, atlas and depth occlusion. Trace a
// short refracted ray to the reflector, so its depth survives a camera orbit
// without adding transparent layers or geometry outside the sealed housing.
const vertex = /* glsl */ `
  // Work in millimetres in the mesh frame. Source pivots differ between the
  // two primary lenses and the five round, bar-mounted light covers.
  vec3 eye = -mvPosition.xyz;
  lbOpticView = vec3(dot(eye, normalize(modelViewMatrix[0].xyz)),
                     dot(eye, normalize(modelViewMatrix[1].xyz)),
                     dot(eye, normalize(modelViewMatrix[2].xyz)));
  lbOpticPos = 1000.0 * position.xy;
`

const common = /* glsl */ `
  varying vec2 lbOpticPos;
  varying vec3 lbOpticView;
`

const optics = /* glsl */ `
  uniform float lbRound;
  uniform float lbHigh;

  // Smooth lines over the pixel footprint. The high-frequency pressings
  // fade at distance so a subpixel lamp does not sparkle as the truck moves.
  float lbRidge(float cycles, float footprint) {
    float fade = 1.0 - smoothstep(.16,.78,footprint);
    return sin(cycles*6.2831853)*fade;
  }
  float lbBand(float x,float radius,float aa) {
    return 1.0-smoothstep(max(0.0,radius-aa),radius+aa,abs(x));
  }

  // Analytical reflection of sky, dark ground and two broad overhead strips.
  // Its radiance is scaled by the scene illumination at the glass, including
  // a shaded lens or the low ambient level in the night lighting test.
  vec3 lbSilver(vec3 r,float blur) {
    float h=r.y+.08*r.x;
    float sky=smoothstep(-.14-blur,.04+blur,h);
    float strip=lbBand(h-.55+.13*r.x,.16,blur+.035);
    float bounce=lbBand(h+.48-.12*r.x,.095,blur+.05);
    float rim=lbBand(r.x-.83,.075,blur+.04);
    vec3 metal=mix(vec3(.104,.123,.136),vec3(.59,.72,.85),sky);
    return metal + vec3(1.16,1.19,1.21)*strip + vec3(.73,.68,.62)*bounce
      + vec3(.53,.59,.65)*rim;
  }

  vec3 lbOpticalResponse(vec3 ambient,vec3 specular,vec3 filament,float engraving){
    vec2 p=lbOpticPos;
    vec3 eye=normalize(lbOpticView);
    float px=clamp(max(length(dFdx(p)),length(dFdy(p))),.05,110.0);
    float soft=min(px*.43,4.0);
    float edge;
    vec2 aperture;
    vec2 radius;
    float depth;
    float drive=1.0;
    float angle;
    if(lbRound>.5){
      // Lens centres on the actual five-lamp rack are spaced 165.06 mm.
      p-=vec2(165.06*floor(p.x/165.06+.5),635.88);
      edge=60.1-length(p);
      aperture=p;
      radius=vec2(55.8);
      depth=38.0;
      angle=0.0;
    }else{
      // Preserve the tapered edges of the cab casting. Both sides share
      // the same reflector layout, mirrored about the vehicle centre.
      eye.x*=sign(p.x);
      p=vec2(abs(p.x),p.y-856.40);
      float inner=p.x-(390.00-.212*p.y);
      float outer=(663.52-.086*p.y)-p.x;
      edge=min(min(inner,outer),76.78-abs(p.y));
      // Keep two discrete cavities at the web. Interpolating the centres
      // would create a spurious strip of filament between the real bulbs.
      float blend=step(512.75,p.x);
      aperture=vec2(p.x-mix(454.0,583.0,blend),p.y);
      radius=vec2(mix(55.5,67.0,blend),69.0);
      depth=mix(43.0,48.0,blend);
      angle=mix(.065,.099,blend);
      // The outer dipped reflector stays lit. The inner driving reflector
      // has only stray light until the high-beam filament is energised.
      drive=mix(mix(.060,1.0,lbHigh),1.0,smoothstep(511.0-soft,514.0+soft,p.x));
    }

    // Vertical prism flutes and transverse bands in the upper and lower
    // rows. Blend rather than quantize the pitch at the row boundaries.
    float row=smoothstep(18.0+lbRound*4.0-soft,22.0+lbRound*4.0+soft,abs(p.y));
    float pitch=mix(7.15,5.45,lbRound);
    float prism=lbRidge(p.x/pitch,px/pitch);
    float fine=lbRidge(2.0*p.x/pitch,2.0*px/pitch);
    float stepY=lbRidge(p.y/5.8,px/5.8);
    float detail=1.0-smoothstep(3.2,13.0,px);
    float press=mix(.55,1.0,row);
    vec2 flute=vec2(.085*prism*press,.028*stepY*(1.0-.7*row));
    vec2 frontSlope=mix(vec2(angle,-.077),p*.0047,lbRound);
    // The following ray is expressed relative to the aperture. Approximate
    // refraction into crown glass (n = 1.52) and the moulded prism wedges.
    vec3 glassN=normalize(vec3(frontSlope+flute,1.0));
    vec3 ray=refract(-eye,glassN,1.0/1.52);
    vec2 slope=ray.xy/max(.48,-ray.z)-frontSlope*.34+flute*.78;
    vec2 entry=aperture/radius;
    vec2 shift=slope*depth/radius;
    // Positive intersection with |entry + t*shift|^2 = 1-t.
    float room=max(0.0,1.0-dot(entry,entry));
    float b=.5+dot(entry,shift);
    float t=clamp(room/max(.001,b+sqrt(b*b+dot(shift,shift)*room)),0.0,1.0);
    vec2 hit=entry+t*shift;
    vec3 bowlN=normalize(vec3(-2.0*depth*hit/radius,1.0));
    vec3 bounce=reflect(normalize(vec3(slope,-1.0)),bowlN);
    float blur=.014+min(px*.016,.38);
    float radial=length(entry);
    float rAA=soft/radius.y;
    float bowl=1.0-smoothstep(.963-rAA,1.0+rAA,radial);
    vec3 silver=lbSilver(bounce,blur);
    float polish=lbBand(radial-.986,.013,rAA);
    float seating=lbBand(radial-1.025,.021,rAA);
    vec3 surround=vec3(.28,.31,.36)*(.91+.16*prism);
    vec3 surface=mix(surround,silver,bowl);
    surface=surface*(1.0-.77*seating*detail)+vec3(.72*polish*detail);
    // A shield and its horizontal filament sit forward of the bowl floor.
    vec2 bulb=(aperture+slope*depth*.52)*vec2(1.0,1.16);
    float br=length(bulb);
    float socket=1.0-smoothstep(8.0-soft,10.0+soft,br);
    float crimp=lbBand(br-9.4,.85,soft);
    float coil=lbBand(bulb.y,1.0,soft)*lbBand(bulb.x,5.6,soft);
    surface=mix(surface,vec3(.11,.12,.13)+vec3(.48)*smoothstep(-4.0,6.0,bulb.y),
                socket*detail);
    surface+=vec3(.57*crimp+.29*coil)*detail;
    // The original lens pattern and moulded optic remain visible on and off.
    float pattern=(.96+.11*prism*press+.045*fine+.032*stepY)*engraving;
    float border=lbBand(edge-3.45,.68,soft)*detail;
    float clear=mix(1.0,smoothstep(1.4-soft,3.4+soft,edge),detail);
    float fresnel=pow(1.0-clamp(dot(eye,glassN),0.0,1.0),4.0);
    vec3 reflection=lbSilver(reflect(-eye,glassN),blur);
    vec3 unlit=mix(vec3(.032),surface*pattern,clear)
              + reflection*(.088+.50*fresnel)+vec3(.58*border);
    // Broaden the hot centre at long distance. Preserve a darker chrome
    // ring so a working lamp reads as a bulb behind glass, even at dusk.
    float central=exp(-br*br*.00188);
    float radiusFade=1.-smoothstep(.55,1.,radial);
    float stripes=.72+.32*prism*press+.16*fine+.075*stepY;
    float glow=.021+.009*prism+bowl*(.046+.133*radiusFade
                +.29*max(0.,silver.r-.24))*stripes;
    glow+=central*(.93+.26*prism)+1.8*coil*detail;
    glow*=1.-.42*seating*detail;
    glow=mix(.83,glow,smoothstep(.0,1.0,detail));
    return ambient*unlit+specular+
           filament*(drive*glow*clear*(.55+.45*pattern));
  }
`

function inject(source, mark, replacement) {
  if (!source.includes(mark)) throw Error('Lightbody optical shader hook missing '+mark)
  return source.replace(mark,replacement)
}

function fit(lens, round) {
  const previous=lens.material,sourceGeometry=lens.geometry
  const material=previous.clone(),geometry=sourceGeometry.clone()
  const high={value:0}
  // Preserve the source colour atlas, depth test and material identity. One
  // shader variant serves both shapes. No new texture, light or draw pass.
  material.metalness=.10
  material.roughness=.22
  material.emissiveIntensity=1
  material.customProgramCacheKey=()=>'lightbody85-pressed-glass-v1'
  material.onBeforeCompile=shader=>{
    shader.uniforms.lbRound={value:round?1:0}
    shader.uniforms.lbHigh=high
    shader.vertexShader=common+inject(shader.vertexShader,
      '#include <project_vertex>','#include <project_vertex>\n'+vertex)
    let fragment=inject(shader.fragmentShader,'#include <map_fragment>',`
      #include <map_fragment>
      float lbEtch=1.0;
      #ifdef USE_MAP
        lbEtch=clamp(.775+1.15*dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)),.76,1.18);
      #endif
      diffuseColor.rgb=vec3(.91);
    `)
    shader.fragmentShader=common+optics+inject(fragment,'#include <opaque_fragment>',`
      outgoingLight=lbOpticalResponse(totalDiffuse,totalSpecular,totalEmissiveRadiance,lbEtch);
      if(!gl_FrontFacing) outgoingLight=totalDiffuse*.055+totalSpecular*.24;
      #include <opaque_fragment>
    `)
  }
  lens.material=material
  lens.geometry=geometry
  return {
    set(on,boost=false){
      high.value=boost?1:0
      if (on) material.emissive.setRGB(2.42,1.97,1.45).multiplyScalar(boost?1.26:1)
      else material.emissive.setRGB(0,0,0)
    },
    release(){
      if(lens.material===material) lens.material=previous
      if(lens.geometry===geometry) lens.geometry=sourceGeometry
      material.dispose()
      geometry.dispose()
    }
  }
}

// Bind once per fitted instance after makePickup and createBeams. Pass the
// same state as the controls adapter, plus high for the high-beam filament.
export function bindFront(root) {
  const cab=root.getObjectByName('LB85_Cab_Headlamp')
  const rack=root.getObjectByName('LB85_Bed_Bar_Spotlights')
  for (const [mesh,material,count] of [[cab,'Headlamp',26],[rack,'Spotlights',140]]) {
    if(!mesh?.isMesh||mesh.material.name!==material||!mesh.material.isMeshStandardMaterial||
        mesh.geometry.attributes.position.count!==count||!mesh.geometry.attributes.uv||
        mesh.material.customProgramCacheKey()==='lightbody85-pressed-glass-v1')
      throw Error('Unexpected or already bound Lightbody '+material+' surface')
  }
  const front=fit(cab,false)
  const roof=fit(rack,true)
  let disposed=false
  function apply({headlights=false,high=false,spots=false,bedBar=true}={}){
    if(disposed)throw Error('Disposed Lightbody lens rig')
    front.set(headlights||high,high)
    roof.set(spots&&bedBar)
  }
  apply()
  return {apply,dispose(){
    if(disposed)return
    disposed=true
    roof.release()
    front.release()
  }}
}
