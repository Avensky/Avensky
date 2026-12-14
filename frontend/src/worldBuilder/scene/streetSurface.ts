import { districtAsphalt } from "../roads/threeCityStreet.ts";
import { southBayAsphaltTerrain } from "../roads/southBayStreet.ts";
import { bridgeDeck, garagePart } from "./structureTrim.ts";
import { createContext, useEffect, useMemo } from "react";
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type MeshStandardMaterial, type Texture } from "three";
import type { LayoutObject } from "../document/layoutDocument.ts";

export const DeckFinish=createContext<MeshStandardMaterial["onBeforeCompile"]|undefined>(undefined);
export const deckMaterials:Record<string,readonly number[]>={
  "wb-bridgeset-bridge03":[10,11,12,13],
  "wb-bridgeset-roadtunnelentrance":[7,8,10,11,12],
  "wb-bridgeset-roadtunnel-30m":[8,10],
  "wb-bridgeset-roadtunnel-15m-tunnelexit":[16,17],
  "wb-bridgeset-underpath03":[5,6,8],
};
export type Finish="asphalt"|"concrete";
export function streetFinish(o:LayoutObject):Finish|undefined {
  if (southBayAsphaltTerrain(o)) return "asphalt";
  if (/^(section-(street|freeway|viaduct)-|junction-(tee|cross|bend)-)/.test(o.piece)) return "asphalt";
  // The excavation tool and tunnel fitter share the "-floor" socket convention.
  // Keep their portable floors in the original batch unless the district already specifies asphalt.
  if (o.piece === "excavated-road" && !o.id.endsWith("-floor")) return "asphalt";
  if (o.id==="mts-parking" || o.id==="mts-drive") return "asphalt";
  if (o.id==="mts-path") return "concrete";
  if (o.piece === "sidewalk") return "concrete";
  if(o.piece==="canal-lift" || districtAsphalt(o))return "asphalt";
  if(o.id.startsWith("cross-street-") && o.piece==="road")return "asphalt";
  if(bridgeDeck(o) || o.piece==="harbor-forecourt" || (o.piece==="exchange-ramp" &&
    (o.id.startsWith("overlook-") || o.id.endsWith("garage-ramp"))))return "asphalt";
  if(/^(?:plaza-\d+-)?park-drive$/.test(o.id) && o.piece==="road")return "asphalt";
  if(o.piece==="garage-apron" || o.piece==="garage-turn" || o.piece==="garage-ramp-turn" ||
    (o.piece==="road" && garagePart(o.id) && o.id.endsWith("-aisle")))return "asphalt";
  if(o.id==="gate-apron" && o.piece==="apron")return "concrete";
  if((o.piece==="road" || o.piece==="intersection" || o.piece==="excavated-road") &&
    /^(geo|parcel|downtown|avenue|airfield|crossing|alpine|regional|arcade|city|promenade)-/.test(o.id))return "asphalt";
  if(o.id.startsWith("exchange-block-") && o.terrain)return "concrete";
}

// One linear data tile. R is crushed aggregate, G is binder variation,
// B is hairline repairs. Sample at two metric scales to break repetition.
export function aggregate(size=512){
  const pixels=new Uint8Array(size*size*4);
  let seed=30517;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const grids=[8,32,128].map(n=>{
    const g=Float32Array.from({length:n*n},random);
    const get=(x:number,y:number)=>g[(y%n)*n+x%n];
    return (x:number,y:number)=>{
      const u=x*n/size,v=y*n/size,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
      return (get(i,j)*(1-a)+get(i+1,j)*a)*(1-b)+(get(i,j+1)*(1-a)+get(i+1,j+1)*a)*b;
    };
  });
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4;
    pixels[i]=Math.floor(255*random());
    pixels[i+1]=Math.round(255*(grids[0](x,y)*.48+grids[1](x,y)*.29+grids[2](x,y)*.23));
    pixels[i+3]=255;
  }
  function vein(x:number,y:number,a:number,n:number,branch:boolean){
    for(let i=0;i<n;i++){
      const ix=(Math.floor(x)%size+size)%size,iy=(Math.floor(y)%size+size)%size;
      pixels[(iy*size+ix)*4+2]=Math.floor((branch?125:235)*Math.sin(Math.PI*i/n)**.35);
      if(!branch && i%79===47)vein(x,y,a+1.15,40,true);
      a+=(random()-.5)*.55;
      x+=Math.cos(a)+(random()-.5)*.76;
      y+=Math.sin(a)+(random()-.5)*.76;
    }
  }
  vein(size*.38,size*.7,-.9,Math.round(.64*size),false);
  return pixels;
}

export function useStreetTile(enabled:boolean){
  const map=useMemo(()=>{
    if(!enabled)return null;
    const tile=new DataTexture(aggregate(),512,512);
    tile.wrapS=tile.wrapT=RepeatWrapping;
    tile.generateMipmaps=true;
    tile.minFilter=LinearMipmapLinearFilter;tile.magFilter=LinearFilter;
    tile.anisotropy=4;
    tile.needsUpdate=true;
    return tile;
  },[enabled]);
  useEffect(()=>()=>map?.dispose(),[map]);
  return map;
}

export function surfaceShader(tile:DataTexture,finish:Finish,photo?: MeshStandardMaterial, scan?: Texture | null): MeshStandardMaterial["onBeforeCompile"] {
  return shader=>{
    shader.uniforms.streetGrain={value:tile};
    if (scan && !photo) {
      shader.uniforms.streetScan = {value: scan};
      shader.fragmentShader = "uniform sampler2D streetScan;\n" + shader.fragmentShader
        .replace("#include <roughnessmap_fragment>", `
          #include <roughnessmap_fragment>
          roughnessFactor=mix(roughnessFactor,measuredRoad.a,.72);
        `).replace("#include <normal_fragment_maps>", `
          #include <normal_fragment_maps>
          vec2 grit = measuredRoad.gb * 2.-1.;
          normal=normalize(normal + mat3(viewMatrix)*vec3(grit.x,0.,grit.y)*.62);
        `);
    } else if(photo){
      shader.uniforms.asphaltAlbedo={value:photo.map};
      shader.uniforms.asphaltNormal={value:photo.normalMap};
      shader.uniforms.asphaltRoughness={value:photo.roughnessMap};
      shader.fragmentShader=`
        uniform sampler2D asphaltAlbedo, asphaltNormal, asphaltRoughness;
      `+shader.fragmentShader.replace("#include <roughnessmap_fragment>",`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,texture2D(asphaltRoughness,streetPoint*.25).g,.72);
      `).replace("#include <normal_fragment_maps>",`
        #include <normal_fragment_maps>
        vec2 grit=texture2D(asphaltNormal,streetPoint*.25).rg*2.-1.;
        normal=normalize(normal+mat3(viewMatrix)*vec3(grit.x,0.,grit.y)*.54);
      `);
    }
    const slabVarying = finish === "concrete" ? "varying vec2 slabPoint;" : "";
    shader.vertexShader=`
      ${slabVarying}
      varying vec2 streetPoint;
      varying vec4 edgeDistance;
      #ifndef USE_INSTANCING
        attribute vec4 walkEdges;
      #endif
    `+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        streetPoint=(modelMatrix*instanceMatrix*vec4(position,1.)).xz;
        vec2 metres=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));
        edgeDistance=vec4((.5+position.xz)*metres,(.5-position.xz)*metres);
        // Flat and graded boxes may use different longitudinal axes.
        if(metres.x>metres.y)edgeDistance=edgeDistance.yxwz;
        ${finish === "concrete" ? "slabPoint=edgeDistance.xy;" : ""}
      #else
        streetPoint=(modelMatrix*vec4(position,1.)).xz;
        edgeDistance=${finish==="asphalt"?"vec4(5.)":"walkEdges"};
        ${finish === "concrete" ? "slabPoint=streetPoint;" : ""}
      #endif
    `);
    shader.fragmentShader=`
      uniform sampler2D streetGrain;
      ${slabVarying}
      varying vec2 streetPoint;
      varying vec4 edgeDistance;
    `+shader.fragmentShader.replace("#include <map_fragment>",`
      #include <map_fragment>
      vec3 chip=texture2D(streetGrain,streetPoint*.25).rgb;
      vec3 stain=texture2D(streetGrain,mat2(.8,.6,-.6,.8)*streetPoint*.057).rgb;
      vec2 curb=min(edgeDistance.xy,edgeDistance.zw);
      float margin=min(curb.x,curb.y);
      float speckle=chip.r-.5;
      float mottling=(chip.g-.5)*.6+(stain.g-.5)*.65;
      ${finish==="asphalt"?`
        ${scan && !photo ? `
          vec4 measuredRoad=texture2D(streetScan,streetPoint/3.);
          float linearAlbedo=pow((measuredRoad.r+.055)/1.055,2.4);
          diffuseColor.rgb*=mix(1.,clamp(linearAlbedo*10.5,.24,3.2),.88);
          speckle*=.27;
        ` : photo?`diffuseColor.rgb*=mix(vec3(1.),texture2D(asphaltAlbedo,streetPoint*.25).rgb*9.,.8);
          speckle*=.34;`:""}
        float track=abs(abs(edgeDistance.x-edgeDistance.z)*.5-2.5);
        float polish=1.-smoothstep(.12,.62,abs(track-.78)+mottling*.38);
        float edge=1.-smoothstep(.05,.72,curb.x);
        float repairMark=1.-smoothstep(.02,.11,abs(stain.g-.29));
        diffuseColor.rgb*=max(.23, .91+speckle*.88+mottling*.92-.13*polish-.12*repairMark-.46*stain.b);
        diffuseColor.rgb+=vec3(.029,.025,.019)*edge;
      `:`
        vec2 slab=slabPoint/vec2(1.8,1.5);
        vec2 line=abs(fract(slab+.5)-.5)*vec2(1.8,1.5);
        float seam=min(line.x,line.y);
        float aa=clamp(max(fwidth(streetPoint.x),fwidth(streetPoint.y)),.003,.08);
        float joint=(1.-smoothstep(.006,.015+aa,seam))*min(1.,.02/aa);
        float tone=fract(sin(dot(mod(floor(slab),67.),vec2(8.7,13.1)))*147.23);
        float face=.88+tone*.11+speckle*.22+mottling*.42-.42*joint-.15*stain.b;
        float lip=1.-smoothstep(.22,.24+aa,margin);
        float groove=1.-smoothstep(.008,.016+aa,abs(margin-.245));
        diffuseColor.rgb*=mix(face,1.07+speckle*.24+mottling*.39,lip)-.36*groove;
      `}
    `);
  };
}
