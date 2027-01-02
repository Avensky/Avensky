import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping,
  type MeshStandardMaterial,
} from "three";
import { bajaLayers } from "./bayColors.ts";

// One 256 KiB tile before mipmaps. R = crushed aggregate, G = cement paste
// and air voids, B/A = two larger scales of mineral and weathering variation.
function aggregateTile() {
  const size=256, mask=size-1;
  const pixels=new Uint8Array(size*size*4);
  let seed=715450;
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const at=(x: number,y: number)=>4*((x&mask)+size*(y&mask));
  const ease=(t: number)=>t*t*(3-2*t);
  const mix=(a: number,b: number,t: number)=>a+(b-a)*t;
  function field(n: number) {
    const values=Array.from({length:n*n},()=>random()*255);
    const value=(x: number,y: number)=>values[x%n+(y%n)*n];
    return (x: number,y: number)=>{
      const u=x*n/size,v=y*n/size,i=Math.floor(u),j=Math.floor(v),s=ease(u-i);
      return mix(mix(value(i,j),value(i+1,j),s),mix(value(i,j+1),value(i+1,j+1),s),ease(v-j));
    };
  }
  const fines=field(64), stone=field(24), clouds=field(7);
  for(let y=0; y<size; ++y) for(let x=0; x<size; ++x) {
    const i=at(x,y), sand=fines(x,y)-127;
    pixels[i]=128+70*(random()-random())+.31*sand;
    pixels[i+1]=133+25*(random()-random())+.16*sand;
    pixels[i+2]=stone(x,y);
    pixels[i+3]=clouds(x,y);
  }
  // Wrap the footprints of individual grains as well as the noise fields.
  for (let j=0; j<16500; ++j) {
    const pore=j<1750, x=Math.floor(random()*size), y=Math.floor(random()*size);
    const radius=pore ? .55+random() : .7+1.44*random();
    const tone=pore ? 12+56*random() : random()<.53 ? 42+58*random() : 167+86*random();
    const stretch=.68+random()*.86, skew=.83*(random()-.5);
    for (let a=-2; a<=2; ++a) for(let b=-2; b<=2; ++b) {
      const dx=a+skew*b, f=1-(dx*dx+stretch*b*b)/(radius*radius);
      if (f<=0) continue;
      const i=at(x+a,y+b)+(pore ? 1 : 0);
      pixels[i]=mix(pixels[i],tone,.89*f);
    }
  }
  const texture=new DataTexture(pixels,size,size);
  texture.name="Palm pavement aggregate";
  texture.wrapS=texture.wrapT=RepeatWrapping;
  texture.magFilter=LinearFilter;
  texture.minFilter=LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.anisotropy=4;
  texture.needsUpdate=true;
  return texture;
}

// Work in local metres relative to Palm with one orientation across sector
// and material seams. Preserve Three's batching and instance transforms.
const position = `
  vec4 palmVertex=vec4(transformed,1.0);
  #ifdef USE_BATCHING
    palmVertex=batchingMatrix*palmVertex;
  #endif
  #ifdef USE_INSTANCING
    palmVertex=instanceMatrix*palmVertex;
  #endif
  vPalm=(modelMatrix*palmVertex).xyz-vec3(6900.0,0.0,14600.0);
`;

const asphalt = `
  float chip=texture2D(palmGrain,vPalm.xz*.68).r-.5;
  float tone=1.0+1.62*chip*palmFine+.38*mineral+.29*weathering;
  palmRoughness=-.095+.14*chip*palmFine+.06*weathering;
  palmHeight=.0024*chip+.0011*mineral;
`;

const concrete = `
  // Blend projections around the fluted shafts, slab edges and deck soffit.
  vec3 w=abs(cross(dFdx(vPalm),dFdy(vPalm)));
  w/=max(max(w.x,w.y),max(w.z,1e-12));
  w*=w;
  w*=w;
  w/=max(dot(w,vec3(1.0)),1e-8);
  vec3 p=vPalm*.91;
  float pore=dot(w,vec3(texture2D(palmGrain,p.zy).g,
    texture2D(palmGrain,p.xz).g,texture2D(palmGrain,p.xy).g))-.5;
  float tone=1.0+1.06*pore*palmFine+.20*mineral+.16*weathering;
  palmRoughness=.04+.11*pore*palmFine+.06*mineral;
  palmHeight=.002*pore+.0006*mineral;
`;

// Use one gravel scale across the two soil batches at the abutments. A
// common mineral tint softens the triangular color breaks where fill from
// the hill meets the lower freeway bank. No extra texture or image requests.
const soil = `
  // One world-space finish across surveyed land, the freeway fill and
  // the visual relief. Keep broad colour changes in aerial views while
  // the smaller grains and normal perturbations fade with distance.
  vec2 bank=abs(vPalm.xz-vec2(415.0,480.0))-vec2(555.0,710.0);
  float overlap=1.0-smoothstep(0.0,74.0,max(bank.x,bank.y));
  vec2 groundUV=vPalm.xz*.0026;
  vec2 loam=texture2D(palmGrain,groundUV).ba-.5;
  vec3 sand=mix(vec3(.31,.285,.144),vec3(.49,.369,.229),
    clamp(.54+1.48*loam.x+.76*loam.y,0.,1.));
  diffuseColor.rgb=mix(diffuseColor.rgb,sand*(1.+.23*weathering+.18*mineral),overlap);
  palmWeight=max(palmWeight,overlap*(1.0-smoothstep(95.0,220.0,length(vViewPosition))));
  palmWeight*=1.0-smoothstep(0.0,35.0,max(bank.x,bank.y));
  vec2 bed=vPalm.xz+vPalm.y*vec2(.28,-.31);
  vec2 gravel=texture2D(palmGrain,bed*.205).rb-.5;
  float fines=texture2D(palmGrain,mat2(.8,.6,-.6,.8)*bed*.77).r-.5;
  float tone= .93 + 1.42*gravel.x + .38*gravel.y + .64*fines + .38*weathering + .32*mineral;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.39,.314,.215),palmWeight*.80);
  palmRoughness=.08;
  palmHeight=.011*gravel.x+.008*gravel.y+.003*fines;
`;

// World-space grains cross the rut edges and carry up the banks. Use the
// same aggregate tile as Palm so the trail needs no extra texture requests.
const trail = `
  vec2 grit=texture2D(palmGrain,vPalm.xz*.31).rb-.5;
  float tone=1.0+1.25*grit.x+.55*grit.y+.55*mineral+.42*weathering;
  palmRoughness=.09+.06*grit.y;
  palmHeight=.008*grit.x+.005*grit.y+.001*mineral;
`;

// Derive shallow relief from the filtered height. Capping the slope avoids
// glints at grazing angles, and mipmaps integrate distant stones into asphalt.
const relief = `
  if (nearPalm) {
    vec3 pu=dFdx(-vViewPosition), pv=dFdy(-vViewPosition);
    vec3 ru=cross(pv,normal), rv=cross(normal,pu);
    float determinantPalm=dot(pu,ru);
    vec3 gradPalm=dFdx(palmHeight)*ru+dFdy(palmHeight)*rv;
    float divisor=max(max(abs(determinantPalm),1e-12),length(gradPalm)*4.0);
    normal=normalize(normal-sign(determinantPalm)*palmWeight*palmRelief*gradPalm/divisor);
  }
`;

function detail(material: MeshStandardMaterial, tile: DataTexture, surface: "asphalt" | "concrete" | "soil" | "trail") {
  material.customProgramCacheKey=()=>"palm-"+surface+"-v2";
  material.onBeforeCompile=shader=>{
    shader.uniforms.palmGrain={value:tile};
    shader.vertexShader="varying vec3 vPalm;\n"+shader.vertexShader.replace(
      "#include <project_vertex>", "#include <project_vertex>\n"+position);
    shader.fragmentShader="varying vec3 vPalm;\nuniform sampler2D palmGrain;\n"+shader.fragmentShader
      .replace("#include <map_fragment>", `#include <map_fragment>
        // Uniform branch avoids sampling textures while driving elsewhere.
        bool nearPalm=${surface==="soil"
          ? "all(lessThan(abs(cameraPosition.xz-vec2(7315.0,15080.0)),vec2(900.0,1060.0)))"
          : "all(lessThan(abs(cameraPosition.xz-vec2(6050.0,14480.0)),vec2(2050.0,1590.0)))"};
        float palmHeight=0.0, palmRoughness=0.0, palmWeight=0.0;
        float palmRange=length(vViewPosition);
        float palmFine=${surface==="concrete" || surface==="asphalt" ? "clamp((96.0-palmRange)/68.0,0.0,1.0)" : "1.0"};
        float palmRelief=${surface==="concrete" || surface==="asphalt" ? "clamp((54.0-palmRange)/42.0,0.0,1.0)" : "1.0"};
        if (nearPalm) {
          vec2 ave=abs(vPalm.xz-vec2(-1190.0,265.0))-vec2(1536.0,620.0);
          vec2 freeway=abs(vPalm.xz-vec2(157.0,-450.0))-vec2(186.0,951.0);
          float edgePalm=min(max(ave.x,ave.y),max(freeway.x,freeway.y));
          vec2 connector=abs(vPalm.xz-vec2(570.0,577.0))-vec2(453.0,474.0);
          edgePalm=min(edgePalm,max(connector.x,connector.y));
          palmWeight=(1.0-smoothstep(0.0,36.0,edgePalm))
            *(1.0-smoothstep(95.0,220.0,length(vViewPosition)));
          vec2 broad=(mat2(.917,.399,-.399,.917)*vPalm.xz+vPalm.y*vec2(.48,.84))*.048;
          vec2 stains=texture2D(palmGrain,broad).ba-.5;
          float mineral=stains.x, weathering=stains.y;
          ${surface==="asphalt" ? asphalt : surface==="soil" ? soil : surface==="trail" ? trail : concrete}
          diffuseColor.rgb*=mix(1.0,clamp(tone,.48,1.73),palmWeight);
        }
      `)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+palmWeight*palmRoughness,.04,1.0);
      `)
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n"+relief);
  };
}

// These two batches also contain unrelated steelwork and dark trim across
// the region. Keep their original finishes away from the Saturn intersection.
// Use a single program and the road tile's filtered channels. The oblique
// projection runs continuously around the shafts and along both curved arms.
function signalFinish(material: MeshStandardMaterial, tile: DataTexture, mast: boolean) {
  material.customProgramCacheKey=()=>"palm-signal-finish-v1";
  material.onBeforeCompile=shader=>{
    shader.uniforms.palmGrain={value:tile};
    shader.uniforms.palmGalvanized={value:mast?1:0};
    shader.vertexShader="varying vec3 vPalm;\n"+shader.vertexShader.replace(
      "#include <project_vertex>", "#include <project_vertex>\n"+position);
    shader.fragmentShader=`
      varying vec3 vPalm;
      uniform sampler2D palmGrain;
      uniform float palmGalvanized;
    `+shader.fragmentShader.replace("#include <metalnessmap_fragment>", `
      #include <metalnessmap_fragment>
      if (all(lessThan(abs(cameraPosition.xz-vec2(6506.0,14664.75)),vec2(200.0)))) {
        vec2 offsetSaturn=abs(vPalm.xz-vec2(-394.0,64.75));
        float finishWeight=(1.0-smoothstep(34.0,46.0,max(offsetSaturn.x,offsetSaturn.y)))
          *(1.0-smoothstep(90.0,150.0,length(vViewPosition)));
        vec2 metalUV=vPalm.xz+vPalm.y*vec2(.73,-.89);
        vec2 grain=texture2D(palmGrain,metalUV*1.7).bg-.5;
        // Powder-coated graphite and satin zinc in linear light. Vary the
        // highlight more than the tint and leave normals smooth at a distance.
        vec3 finishTint=mix(vec3(.021,.026,.031),vec3(.47,.52,.56),palmGalvanized);
        float fleck=mix(.05*grain.y,.095*grain.x+.04*grain.y,palmGalvanized);
        diffuseColor.rgb=mix(diffuseColor.rgb,finishTint*(1.0+fleck),finishWeight);
        roughnessFactor=mix(roughnessFactor,mix(.65,.44,palmGalvanized)+.08*grain.x,finishWeight);
        metalnessFactor=mix(metalnessFactor,mix(.035,.32,palmGalvanized),finishWeight);
      }
    `);
  };
}

// A slope offset of -1 can pull the asphalt an entire screen pixel toward
// the driver. From a low camera that hides even the raised bike markings.
// Separate coincident layers by fixed depth units instead. Recess the soil
// rather than pulling the road through the green crossing and bike stencils.
// The latter share materials with signs and plants, so keep them unbiased.
function pavementDepth(materials: readonly MeshStandardMaterial[]) {
  for (const [layer, units] of [[1,1], [5,1], [2,0], [3,-1], [4,-1]]) {
    const mat=materials[layer-1];
    mat.polygonOffset=units!==0;
    mat.polygonOffsetFactor=0;
    mat.polygonOffsetUnits=units;
  }
}

// Both signed WebGL views own their own material array and one shared tile.
// Paint, foliage, lenses and water keep their existing shader programs.
export function detailPalmMaterials(materials: readonly MeshStandardMaterial[]) {
  pavementDepth(materials);
  const tile=aggregateTile();
  detail(materials[1],tile,"asphalt");
  detail(materials[0],tile,"soil");
  detail(materials[4],tile,"soil");
  detail(materials[6],tile,"concrete");
  detail(materials[9],tile,"soil");
  signalFinish(materials[7],tile,true);
  signalFinish(materials[14],tile,false);
  for(let layer=bajaLayers.dirt;layer<=bajaLayers.sandTrack;layer++) {
    if(materials[layer-1]) detail(materials[layer-1],tile,"trail");
  }
  return ()=>tile.dispose();
}
