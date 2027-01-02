import { Color, DataTexture, RedFormat, type BufferGeometry, type MeshStandardMaterial } from "three";
import { FLEET_SURFACES, sharedLinerGrain } from "./fleetMaterialLibrary.ts";

export type LinerFit = {
  vertices: number;
  indices: number;
  fingerprint: number;
  // Half-open triangle intervals in the installed mesh, including raised ribs.
  faces: readonly (readonly [number,number])[];
  floor: number;
  pitch: number; // zero when the model already has physical ribs
};

type Region = { fit:LinerFit; texture:DataTexture; users:number };
const regions = new WeakMap<BufferGeometry,Region>();

// A byte per vertex identifies the liner inside a shared trim draw. Keep
// the original index, groups, UVs and buffers intact for paint and damage.
function regionFor(g:BufferGeometry, fit:LinerFit) {
  const {index, attributes:{position}, drawRange} = g;
  if (!index || index.count!==fit.indices || position?.itemSize!==3 ||
      position.count!==fit.vertices || drawRange.start || drawRange.count<index.count) return;
  const cached = regions.get(g);
  if (cached) return cached.fit===fit ? cached : undefined;
  const rows = Math.ceil(position.count/256);
  const mask = new Uint8Array(256*rows);
  let hash = 2166136261;
  const fold = (value:number) => { hash = Math.imul(hash^value,16777619); };
  let previous=0;
  for (const [start,end] of fit.faces) {
    if (start<previous || end<=start || end*3>index.count) return;
    previous=end;
    for (let i=start*3; i<end*3; i++) {
      const v=index.getX(i);
      if (v>=position.count) return;
      fold(v);
      if (mask[v]) continue;
      mask[v]=255;
      fold(Math.round(position.getX(v)*1000));
      fold(Math.round(position.getY(v)*1000));
      fold(Math.round(position.getZ(v)*1000));
    }
  }
  if ((hash>>>0)!==fit.fingerprint) return;
  // Reject a replacement that welds a liner vertex to exterior trim.
  let cursor=0;
  for (const [start,end] of fit.faces) {
    for (; cursor<start*3; cursor++) if (mask[index.getX(cursor)]) return;
    cursor=end*3;
  }
  for (; cursor<index.count; cursor++) if (mask[index.getX(cursor)]) return;
  const texture=new DataTexture(mask,256,rows,RedFormat);
  texture.name="cargo liner region";
  texture.needsUpdate=true;
  const region={fit,texture,users:0};
  regions.set(g,region);
  return region;
}

const vary = `
  varying vec4 vLinerPoint;
  varying vec3 vLinerNormal;
`;

// Metre projection works on unwrapped and untextured beds. Fade the molded
// ridges before they reach pixel scale. On ribbed steel keep the real profile.
const surface = `
  vec3 bedP = vLinerPoint.xyz;
  vec3 bedN = normalize(vLinerNormal);
  float bedMask = vLinerPoint.w * smoothstep(bedFloor-.035,bedFloor-.012,bedP.y);
  vec2 bedUV = bedP.xz + bedP.y * vec2(abs(bedN.x),abs(bedN.z));
  vec4 bedGrain = texture2D(bedTile,bedUV/.40);
  float bedPhase = bedP.x / max(.01,bedPitch);
  float bedFilter = 1. - smoothstep(.14,.48,fwidth(bedPhase));
  float bedDeck = smoothstep(.72,.96,bedN.y) * (1.-smoothstep(.04,.105,bedP.y-bedFloor));
  float bedStrength = bedFilter * bedDeck * step(.001,bedPitch);
  float bedWave = cos(6.2831853*bedPhase);
  float bedCrown = smoothstep(-.62,.62,bedWave);
  float bedWear = bedGrain.a * (.45 + .55*bedCrown*bedStrength);
  float bedTone = .76 + .43*bedGrain.b + .31*bedWear + bedStrength*(.25*bedCrown-.14);
  diffuseColor.rgb = mix(diffuseColor.rgb,bedBase*bedTone,bedMask);
`;

const relief = `
  vec2 bedSlope=(bedGrain.rg-.5)*.46;
  bedSlope.x -= bedStrength*.18*sin(6.2831853*bedPhase)*(1.-smoothstep(.25,.98,abs(bedWave)));
  vec3 bedX=dFdx(-vViewPosition), bedY=dFdy(-vViewPosition);
  vec3 bedRx=cross(bedY,normal), bedRy=cross(normal,bedX);
  float bedDet=dot(bedX,bedRx);
  vec3 bedGrad=dot(bedSlope,dFdx(bedUV))*bedRx + dot(bedSlope,dFdy(bedUV))*bedRy;
  normal=normalize(normal-bedMask*sign(bedDet)*bedGrad/max(abs(bedDet),1e-10));
`;

export function fitCargoLiner(source:MeshStandardMaterial, geometry:BufferGeometry, fit:LinerFit) {
  const region=regionFor(geometry,fit);
  if (!region) return;
  region.users++;
  const material=source.clone();
  const key=source.customProgramCacheKey();
  const preset=FLEET_SURFACES["bed-liner"];
  material.customProgramCacheKey=()=>key+"|cargo-liner-v1";
  material.onBeforeCompile=function(shader,renderer) {
    source.onBeforeCompile.call(this,shader,renderer);
    Object.assign(shader.uniforms,{
      bedRegion:{value:region.texture},bedTile:{value:sharedLinerGrain()},
      bedFloor:{value:fit.floor},bedPitch:{value:fit.pitch},bedBase:{value:new Color(preset.color)},
    });
    shader.vertexShader = vary+"uniform highp sampler2D bedRegion;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>",`#include <begin_vertex>
      ivec2 bedAddress = ivec2(gl_VertexID & 255, gl_VertexID >> 8);
      vLinerPoint=vec4(position,texelFetch(bedRegion,bedAddress,0).r);
      vLinerNormal=normal;`);
    shader.fragmentShader = vary+`
      uniform sampler2D bedTile;
      uniform float bedFloor,bedPitch;
      uniform vec3 bedBase;
    `+shader.fragmentShader
      .replace("#include <color_fragment>","#include <color_fragment>\n"+surface)
      .replace("#include <metalnessmap_fragment>",`#include <metalnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,${preset.roughness}+.1*(bedGrain.b-.5)-.14*bedWear,bedMask);
        metalnessFactor=mix(metalnessFactor,${preset.metalness},bedMask);`)
      .replace("#include <normal_fragment_maps>","#include <normal_fragment_maps>\n"+relief);
  };
  return {material,release() {
    material.dispose();
    if (--region.users===0) {
      regions.delete(geometry);
      region.texture.dispose();
    }
  }};
}
