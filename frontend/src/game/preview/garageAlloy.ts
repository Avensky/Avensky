import {wheelExposure} from "./fleetLighting";
import {Mesh, MeshStandardMaterial, Vector4, type Object3D} from "three";
import type {StagingTestVehicle} from "../../vehicles/stagingTestVehicles";

// Some exports pack the wheel face into the same atlas as painted panels.
// Work in axle coordinates and preserve colored brakes, decals and rubber.
const finishes=new Set(["review-model-3-realistic-graphics","review-trueno-ae86-1985",
  "review-civic-ek9-spoon","review-corvette-stingray-c8-2019","review-gr86-zn8-xeno-wide"]);
export function garageAlloy(root:Object3D,car:StagingTestVehicle){
  const exposure=wheelExposure(car.id);
  if(car.motion!=="ground" || (exposure==="standard" && !finishes.has(car.id)))return;
  // Trucks have more sidewall. Keep the smaller wheel mask away from
  // the rubber, and leave dark inset surfaces on bright wheels alone.
  const limit=exposure==="bright" ? ".575" : ".64";
  const shade=exposure==="bright" ? "baseRim.r>.18" :
    exposure==="dark" ? "baseRim.r<.15" : "true";
  const axles=new Vector4(car.frontTrack/2,car.frontAxle,car.rearTrack/2,car.rearAxle);
  const seen=new Set<MeshStandardMaterial>(),restore:(()=>void)[]=[];
  root.traverse(node=>{
    if(!(node instanceof Mesh))return;
    for(const m of Array.isArray(node.material)?node.material:[node.material]){
      if(!(m instanceof MeshStandardMaterial)||seen.has(m)||m.transparent||
        /tire|tyre|rubber|brake|disc|rotor|caliper|badge|logo|decal|light|glass/i.test(m.name))continue;
      seen.add(m);
      const before=m.onBeforeCompile,key=m.customProgramCacheKey,program=key.call(m);
      m.customProgramCacheKey=()=>program+"|garage-machined-face-"+exposure;
      m.onBeforeCompile=function(shader,renderer){
        before.call(this,shader,renderer);
        shader.uniforms.rimMatrix={value:root.matrixWorld};
        shader.uniforms.rimAxes={value:axles};
        shader.uniforms.tireRadius={value:car.wheelRadius};
        shader.vertexShader="uniform mat4 rimMatrix; varying vec3 rimPoint;\n"+shader.vertexShader.replace("#include <project_vertex>",`
          rimPoint=(inverse(rimMatrix)*modelMatrix*vec4(transformed,1.)).xyz;
          #include <project_vertex>`);
        shader.fragmentShader="varying vec3 rimPoint; uniform vec4 rimAxes; uniform float tireRadius;\n"+shader.fragmentShader.replace("#include <lights_physical_fragment>",`
          vec2 hub=rimPoint.z>0.?rimAxes.xy:rimAxes.zw;
          float radial=length(rimPoint.yz-vec2(tireRadius,hub.y))/tireRadius;
          float outboard=abs(rimPoint.x)-hub.x;
          vec3 baseRim=diffuseColor.rgb;
          float chroma=max(max(baseRim.r,baseRim.g),baseRim.b)-min(min(baseRim.r,baseRim.g),baseRim.b);
          float toolMarks=cos(radial*450.)*(1.-smoothstep(.002,.008,fwidth(radial)));
          if(radial<${limit} && ${shade} && radial>.085 && outboard>.014 && outboard<.18 && chroma<.035){
            float face=abs(dot(normal,normalize(vViewPosition)));
            vec3 silver=mix(vec3(.115,.134,.155),vec3(.36,.40,.45),smoothstep(.025,.64,baseRim.r));
            ${exposure==="bright" ? "silver*=.67;" : ""}
            ${exposure==="dark" ? "silver*=.64;" : ""}
            diffuseColor.rgb=silver*(.69+.24*face+.07*toolMarks);
            metalnessFactor=.82;
            roughnessFactor=.29+.055*toolMarks;
            totalEmissiveRadiance=diffuseColor.rgb*(.18+.30*pow(1.-clamp(face,0.,1.),2.));
          }
          #include <lights_physical_fragment>`);
      };
      m.needsUpdate=true;
      restore.push(()=>{m.onBeforeCompile=before;m.customProgramCacheKey=key;m.needsUpdate=true;});
    }
  });
  return ()=>restore.forEach(fn=>fn());
}
