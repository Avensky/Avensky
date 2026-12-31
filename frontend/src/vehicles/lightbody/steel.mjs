import {BufferAttribute,DataTexture,RepeatWrapping,LinearFilter,LinearMipmapLinearFilter} from 'three'

// Separate the stamped clamps, molded covers and pipework inside each indexed
// primitive. These ranges belong to Lightbody85.glb. Never apply to another LOD.
const fittings=[
  ['Guard_Brushed_hardware',2515322131,i=>{
    const k=i%902
    return i>=1804||k>=814?0:k>=764?7:1
  }],
  ['Bed_Bar_Brushed_hardware',3581536238,i=>{
    if(i<576)return 2
    const k=(i-576)%158
    return k<18?0:k<108?8:7
  }],
  ['Steps_Brushed_hardware',3209294812,()=>3],
  ['Exhaust_Trim',2460712919,i=>i<282?4:i>=432||(i>=350&&i<364)?6:5]
]

function classify(root,[name,pin,zone]){
  const mesh=root.getObjectByName('LB85_'+name)
  const index=mesh?.geometry?.index?.array
  let hash=0
  if(index)for(const i of index)hash=(hash*33+i)>>>0
  if(!mesh?.isMesh||!mesh.material.isMeshStandardMaterial||hash!==pin||
      mesh.geometry.hasAttribute('lbSteel'))throw Error('Unexpected Lightbody hardware '+name)
  const data=new Uint8Array(mesh.geometry.attributes.position.count).fill(255)
  for(let i=0;i<index.length;i++){
    const id=zone(Math.floor(i/3)),vertex=index[i]
    if(data[vertex]!==255&&data[vertex]!==id)throw Error('Mixed steel boundary '+name)
    data[vertex]=id
  }
  return {mesh,geometry:mesh.geometry,material:mesh.material,data}
}

// Shared linear finish tile. Red is directional polish, green is local surface
// slope, blue is a lower frequency roughness variation. A full mip chain
// prevents thin marks turning into sparkles at a distance.
function grainMap(){
  const n=128,data=new Uint8Array(n*n*4)
  let seed=213
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296-.5
  for(let j=0;j<n;j++){
    const line=rand(),phase=rand()*6.283,width=rand()
    for(let i=0;i<n;i++){
      const k=(j*n+i)*4
      const a=i*6.283185/n,b=j*6.283185/n
      data[k]=128+line*(117+42*Math.sin(3*a+phase))+rand()*74
      data[k+1]=128+width*149+rand()*73
      data[k+2]=128+41*Math.sin(3*b+a+Math.cos(a))+27*Math.sin(7*a-b)+rand()*48
      data[k+3]=255
    }
  }
  const t=new DataTexture(data,n,n)
  t.name='Lightbody drawn stainless steel'
  t.wrapS=t.wrapT=RepeatWrapping;t.magFilter=LinearFilter
  t.minFilter=LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4
  t.needsUpdate=true
  return t
}

const vary='varying vec4 lbStock;\n'
const surface=/* glsl */ `
  // Work in local millimetres, independent of the donor trim UV atlas.
  vec3 lbP=lbStock.xyz;
  float lbId=lbStock.w;
  float lbX=abs(lbP.x);
  float lbY=lbP.y;
  float lbZ=lbP.z;
  vec3 lbFilm=vec3(.536,.566,.598);
  float lbMetal=.875;
  float lbRough=.294;
  float lbGain=1.;
  float lbWear=0.;
  float lbFlute=0.;
  float lbDark=0.;
  float lbWeld=1000.;
  float lbPx=max(.12,length(fwidth(lbP))*.48);
  float lbFine=1.-smoothstep(.9,4.5,lbPx);
  vec2 lbStroke=vec2(lbP.x,.65*lbY-.77*lbZ);
  if(lbId<.5){
    // Original textured black grommets, guard fog covers and backing plate.
    lbFilm=diffuseColor.rgb;lbMetal=.14;lbRough=.49;lbGain=0.;
  }else if(lbId<1.5){
    // The three crossbars meet stamped uprights with inset joints.
    float rail=clamp((430.-lbY)/420.,0.,1.);
    float collar=abs(lbX-(246.+46.*rail));
    float endGap=collar-27.;
    float crossRail=min(abs(lbY-212.)-17.,min(abs(lbY-430.)-17.,abs(lbY-14.)-29.));
    if(endGap<.5||lbX>782.){
      lbStroke=vec2(lbY,.7*lbX+.71*lbZ);
      if(endGap<.5){
        lbRough=.366;lbFilm*=.56;lbGain=.64;
        lbGain*=.75+.25*smoothstep(-25.,45.,lbZ);
      }
    }
    if(crossRail<1.5)lbWeld=endGap;
    lbGain*=.6+.4*smoothstep(-80.,-15.,lbZ);
  }else if(lbId<2.5){
    // Bed hoop and rear braces. Darkened ferrules where the tubes seat.
    if(lbX>520.)lbStroke=vec2(lbY+.6*lbZ,.85*lbX+.6*lbZ-.26*lbY);
    float foot=lbY+(lbZ< -360.?249.:507.);
    float junction=length(vec2(lbX-609.,lbY-325.))-22.;
    if(lbY<370.&&lbY>280.&&lbZ> -50.)lbWeld=junction;
    if(foot<28.){
      lbDark=1.-smoothstep(24.-lbPx,26.+lbPx,foot);
      lbWeld=foot-26.;
    }
    lbGain*=.43+.57*smoothstep(1.,54.,foot);
    lbRough=.31;
  }else if(lbId<3.5){
    // Extruded rail with a recessed ribbed rubber foot pad. The rounded
    // corners and grooves resolve according to the projected pixel size.
    lbStroke=vec2(lbZ,.68*lbX-.735*lbY);
    vec2 deck=vec2(lbX-864.8,lbZ+10.);
    vec2 q=abs(deck)-vec2(33.,317.);
    float radius=length(max(q,0.))+min(max(q.x,q.y),0.)-11.;
    float tread=(1.-smoothstep(-lbPx,lbPx,radius))*smoothstep(-63.,-56.,lbY);
    float ribs=sin(6.283185*deck.x/8.);
    lbDark=tread;
    lbFlute=lbFine*tread*ribs;
    lbWear=lbFine*(1.-smoothstep(.4,2.1,abs(radius-2.)))*smoothstep(-63.,-56.,lbY);
    float side=1.-smoothstep(2.,5.,abs(abs(lbY+74.)-13.));
    lbDark=max(lbDark,side*smoothstep(54.,59.,abs(deck.x))*.63);
    lbGain*=.44+.56*smoothstep(748.,842.,lbX);
    lbRough=.36;
  }else if(lbId<6.5){
    lbStroke=vec2(lbZ,.62*lbP.x-.78*lbY);
    if(lbId<4.5){
      lbFilm=vec3(.28,.255,.225);lbRough=.49;lbGain=.41;
      lbWeld=min(abs(lbZ-845.),abs(lbZ-1281.));
    }else if(lbId<5.5){
      float lip=lbZ+1251.+(lbY-116.)*.69;
      lbFilm*=mix(vec3(.96,.97,.99),vec3(.83,.71,.59),smoothstep(110.,230.,lip));
      lbWeld=lip-20.;lbRough=.27;
    }else{
      lbFilm=vec3(.011,.010,.009);lbGain=.016;lbMetal=.28;lbRough=.83;
    }
  }else{
    lbStroke=vec2(lbY,.72*lbZ-.69*lbP.x);
    if(lbId<7.5){
      lbFilm*=.45;lbRough=.38;lbGain=.63;
    }else{
      lbFilm*=.94;lbRough=.255;
      lbDark=1.-smoothstep(33.-lbPx,34.+lbPx,lbZ);
    }
  }
`
const finish=/* glsl */ `
  vec3 lbLines=texture2D(lbBrush,lbStroke/vec2(291.,81.)).rgb-.5;
  float lbBead=(1.-smoothstep(.4,2.6,abs(lbWeld-2.5)))*lbFine;
  float lbCrease=1.-smoothstep(.2,4.6,abs(lbWeld));
  lbGain*=(1.-.44*lbCrease+.22*lbBead)*(1.-.47*lbWear);
  lbFilm*=1.+.25*lbLines.r+.086*lbLines.b;
  lbRough=clamp(lbRough+.154*lbLines.g+.128*lbLines.b+.071*lbCrease,.205,.89);
  lbFilm=mix(lbFilm,vec3(.024,.027,.030)*(1.+.34*lbFlute),lbDark);
  lbMetal=mix(lbMetal,.026,lbDark);
  lbRough=mix(lbRough,.78,lbDark);
  lbGain*=1.-.956*lbDark;
  diffuseColor.rgb=lbFilm;
  roughnessFactor=lbRough;
  metalnessFactor=lbMetal;
`

const reflected=/* glsl */ `
  // Keep Three's direct lighting and any scene-provided image lighting.
  // For an inspection scene without a probe, use two broad ceiling strips,
  // shaded ground and a soft horizon, scaled by the actual light level.
  #ifndef USE_ENVMAP
    vec3 lbRay=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
    float lbSky=dot(ambientLightColor,vec3(.213,.715,.072));
    #if NUM_HEMI_LIGHTS > 0
      lbSky+=dot(hemisphereLights[0].skyColor,vec3(.213,.715,.072))*.69;
    #elif NUM_DIR_LIGHTS > 0
      lbSky+=dot(directionalLights[0].color,vec3(.213,.715,.072))*.45;
    #endif
    float lbH=lbRay.y+.065*lbRay.x;
    float lbBlur=lbRough*lbRough*.83+min(.18,fwidth(lbH)*.42);
    float lbUp=smoothstep(-.05-lbBlur,.09+lbBlur,lbH);
    float lbStrip=1.-smoothstep(.062-lbBlur,.084+lbBlur,abs(lbH-.47-.19*lbRay.z));
    float lbBounce=1.-smoothstep(.024-lbBlur,.061+lbBlur,abs(lbH+.33+.08*lbRay.x));
    float lbDeck=1.-smoothstep(.008-lbBlur,.02+lbBlur,abs(lbH+.085));
    vec3 lbRoom=mix(vec3(.057,.050,.046),vec3(.286,.323,.370),lbUp);
    lbRoom+=vec3(.83,.84,.86)*lbStrip+vec3(.255,.244,.22)*lbBounce;
    lbRoom*=1.-.59*lbDeck;
    float lbFresnel=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);
    outgoingLight+=lbRoom*lbGain*clamp(lbSky,0.,1.32)*(.61+.62*lbFresnel)
      *(1.+.35*lbLines.r-.29*lbLines.g+.23*lbBead);
  #endif
`

function hook(source,token,code){
  if(!source.includes(token))throw Error('Three shader hook changed '+token)
  return source.replace(token,code)
}
function prepare(material,brush){
  const m=material.clone()
  m.color.setRGB(1,1,1)
  m.customProgramCacheKey=()=>'lb85-steel-1'
  m.onBeforeCompile=shader=>{
    shader.uniforms.lbBrush={value:brush}
    shader.vertexShader=vary+'attribute float lbSteel;\n'+hook(shader.vertexShader,
      '#include <begin_vertex>','#include <begin_vertex>\nlbStock=vec4(position*1000.,lbSteel);')
    let f=vary+'uniform sampler2D lbBrush;\n'+shader.fragmentShader
    f=hook(f,'#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n'+surface+finish)
    f=hook(f,'#include <normal_fragment_maps>',`
      vec3 lbClean=normal;
      #include <normal_fragment_maps>
      if(lbId>.5){
        // Keep embossed donor normals on the original dark covers. Relief
        // on the drawn tubes follows stock space instead of stretched UVs.
        vec3 lbAxis=normalize((viewMatrix*vec4(.73,.64,-.23,0.)).xyz);
        normal=normalize(lbClean+lbAxis*(.042*lbLines.g+.032*lbBead+.11*lbFlute));
      }
    `)
    shader.fragmentShader=hook(f,'#include <opaque_fragment>',reflected+'\n#include <opaque_fragment>')
  }
  return m
}

export function bindSteel(root){
  const targets=fittings.map(f=>classify(root,f))
  const brush=grainMap()
  for(const t of targets){
    t.surface=prepare(t.material,brush)
    t.copy=t.geometry.clone()
    t.copy.setAttribute('lbSteel',new BufferAttribute(t.data,1))
    t.mesh.geometry=t.copy
    t.mesh.material=t.surface
  }
  let active=true
  return {dispose(){
    if(!active)return
    active=false
    for(const t of targets){
      if(t.mesh.geometry===t.copy)t.mesh.geometry=t.geometry
      if(t.mesh.material===t.surface)t.mesh.material=t.material
      t.copy.dispose();t.surface.dispose()
    }
    brush.dispose()
  }}
}
