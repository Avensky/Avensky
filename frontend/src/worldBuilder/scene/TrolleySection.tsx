import {Suspense,useEffect,useMemo,type ReactNode} from "react";
import {Color,Mesh,MeshStandardMaterial} from "three";
import {assetAvailable,stagingAssetsEnabled} from "../../assets/runtimeAssets";
import {useAssetGLTF} from "../../assets/useAssetGLTF";
import {AssetBoundary} from "../../components/debugger/AssetBoundary";
import type {TrolleyLivery} from "../document/layoutDocument";

const url="/models/staging-evaluation/vehicles/transit/skoda39t.glb";
const fitted=stagingAssetsEnabled || (import.meta.env.DEV && import.meta.env.VITE_LOCAL_TRANSIT==="1");
type Section={name:"Front"|"Rear";livery:TrolleyLivery;cabin?:ReactNode};

// The two car meshes share the hinge origin. Use model-space metres for
// continuous graphics on both sides and on either side of the bellows.
function painted(source:MeshStandardMaterial,livery:TrolleyLivery){
  const material=source.clone();
  material.customProgramCacheKey=()=>"skoda-paint-v1";
  material.onBeforeCompile=shader=>{
    shader.uniforms.bodyColor={value:new Color(livery.paint)};
    shader.uniforms.wrapStyle={value:livery.wrap==="plain"?0:livery.wrap==="stripe"?1:2};
    shader.vertexShader="varying vec3 tramPoint;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\ntramPoint = position;");
    shader.fragmentShader="varying vec3 tramPoint; uniform vec3 bodyColor; uniform int wrapStyle;\n"+
      shader.fragmentShader.replace("#include <map_fragment>",`#include <map_fragment>
        vec3 base = diffuseColor.rgb;
        float paintMask = smoothstep(0.08, 0.48, base.r - max(base.g, base.b));
        float height = tramPoint.y;
        vec3 panel = bodyColor * (base.r / 0.584);
        if (wrapStyle == 1 && (abs(height - 0.76) < 0.095 || abs(height - 1.01) < 0.035))
          panel = vec3(0.98, 0.92, 0.74);
        if (wrapStyle == 2) {
          float wave = height - 0.86 - 0.24 * sin(tramPoint.z * 0.84);
          if (wave < 0.0) panel = vec3(0.012, 0.19, 0.28);
          if (abs(wave) < 0.075) panel = vec3(0.44, 0.96, 0.94);
        }
        diffuseColor.rgb = mix(base, panel, paintMask);`);
  };
  return material;
}

function FittedSection({name,livery,cabin}:Section){
  const {scene}=useAssetGLTF(url);
  const occupied=name==="Front" && !!cabin;
  const part=useMemo(()=>{
    const node=scene.getObjectByName(name)?.clone(true);
    if(!node)throw Error("Missing tram section "+name);
    const owned=new Set<MeshStandardMaterial>();
    node.traverse(child=>{
      if(!(child instanceof Mesh))return;
      const tint=(m:MeshStandardMaterial)=>{
        // This fitted 39T has two panes per window, both with texture alpha
        // 140/255. Retain about 54% combined transmission on the occupied car.
        if(occupied && m.name==="Glass" && m.transparent && m.map){
          const glass=m.clone();
          glass.opacity*=.48;
          glass.depthWrite=false;
          owned.add(glass);
          return glass;
        }
        if(m.name!=="TrolleyPaint")return m;
        const result=painted(m,livery);
        owned.add(result);
        return result;
      };
      child.material=Array.isArray(child.material)?child.material.map(tint):tint(child.material);
    });
    return {node,owned};
  },[scene,name,livery,occupied]);
  useEffect(()=>()=>part.owned.forEach(m=>m.dispose()),[part]);
  // The fitted sections share a hinge origin. Keep seats inside this
  // loading boundary so neither a distant shell nor a failed fit has riders.
  return <><primitive object={part.node} dispose={null}/>{occupied && cabin}</>;
}

export function TrolleySection({near,fallback,...props}:Section&{near:boolean;fallback:ReactNode}){
  if(!near||!fitted||!assetAvailable(url))return fallback;
  return <AssetBoundary resetKey={url} fallback={fallback}>
    <Suspense fallback={fallback}><FittedSection {...props}/></Suspense>
  </AssetBoundary>;
}
