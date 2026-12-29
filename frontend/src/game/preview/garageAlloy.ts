import {rimExtent, wheelExposure} from "./fleetLighting";
import {Mesh, MeshStandardMaterial, Vector3, Vector4, type Object3D} from "three";
import type {StagingTestVehicle} from "../../vehicles/stagingTestVehicles";

// Some exports pack the wheel face into the same atlas as painted panels.
// Work in axle coordinates and preserve colored brakes, decals and rubber.
const finishes=new Set(["review-model-3-realistic-graphics","review-trueno-ae86-1985",
  "review-civic-ek9-spoon","review-corvette-stingray-c8-2019","review-gr86-zn8-xeno-wide"]);
export function garageAlloy(root:Object3D,car:StagingTestVehicle,cabin?:{value:number}){
  const exposure=wheelExposure(car.id);
  // The Baja now carries baked metallic/roughness maps on all six wheels.
  const alloy=car.id!=="review-tacoma-baja" && (exposure!=="standard" || finishes.has(car.id));
  if(car.motion!=="ground" || (!alloy && !cabin))return;
  // The lifted Sierra's deep dish curves inward behind the track plane.
  // Keep the hub, painted accents, brake hardware and sidewall outside.
  const deep=car.id==="review-sierra-2500-hd-double-cab";
  const depth=deep ? "outboard>-.105 && outboard<.34" : "outboard>.014 && outboard<.18";
  const size=new Vector3().fromArray(car.dimensions);
  const limit=rimExtent(car.id);
  const shade=exposure==="bright" ? "baseRim.r>.18" :
    exposure==="dark" ? "baseRim.r<.15" : "true";
  const axles=new Vector4(car.frontTrack/2,car.frontAxle,car.rearTrack/2,car.rearAxle);
  const seen=new Set<MeshStandardMaterial>(),restore:(()=>void)[]=[];
  root.traverse(node=>{
    if(!(node instanceof Mesh))return;
    for(const m of Array.isArray(node.material)?node.material:[node.material]){
      if(!(m instanceof MeshStandardMaterial)||seen.has(m)||m.transparent||m.userData.mirrorFace||m.userData.passiveReflector||
        /tire|tyre|rubber|brake|disc|rotor|caliper|badge|logo|decal|light|glass/i.test(m.name))continue;
      seen.add(m);
      const before=m.onBeforeCompile,key=m.customProgramCacheKey,program=key.call(m);
      m.customProgramCacheKey=()=>program+"|garage-machined-face-"+exposure+"-"+limit+"-"+deep+"-"+alloy+"-"+!!cabin;
      m.onBeforeCompile=function(shader,renderer){
        before.call(this,shader,renderer);
        shader.uniforms.rimMatrix={value:root.matrixWorld};
        shader.uniforms.rimAxes={value:axles};
        shader.uniforms.tireRadius={value:car.wheelRadius};
        shader.vertexShader="uniform mat4 rimMatrix; varying vec3 rimPoint;\n"+shader.vertexShader.replace("#include <project_vertex>",`
          rimPoint=(inverse(rimMatrix)*modelMatrix*vec4(transformed,1.)).xyz;
          #include <project_vertex>`);
        shader.fragmentShader="varying vec3 rimPoint; uniform vec4 rimAxes; uniform float tireRadius;\n"+shader.fragmentShader;
        if(cabin){
          shader.uniforms.cabinSize={value:size};
          shader.uniforms.browseFill=cabin;
          // Restrict soft bounce to opaque geometry inside the passenger cell.
          // Keep the roof, outer panels, owner tint and windshield reflections.
          shader.fragmentShader="uniform vec3 cabinSize; uniform float browseFill;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
            vec3 localCab=vec3(abs(rimPoint.x),rimPoint.y,rimPoint.z)/cabinSize;
            float insideCab=(1.-smoothstep(.30,.401,localCab.x))
              *smoothstep(.36,.57,localCab.y)*(1.-smoothstep(.83,.952,localCab.y))
              *smoothstep(-.32,-.19,localCab.z)*(1.-smoothstep(.14,.256,localCab.z));
            float lowLight=1.-smoothstep(.04,.35,dot(outgoingLight,vec3(.2126,.7152,.0722)));
            float surface=.36+.64*abs(dot(normal,normalize(vViewPosition)));
            outgoingLight+=insideCab*browseFill*lowLight*surface*
              (vec3(.023,.025,.029)+sqrt(max(outgoingLight,vec3(0.)))*.32);
            #include <opaque_fragment>`);
        }
        if(alloy)shader.fragmentShader=shader.fragmentShader.replace("#include <lights_physical_fragment>",`
          vec2 hub=rimPoint.z>0.?rimAxes.xy:rimAxes.zw;
          float radial=length(rimPoint.yz-vec2(tireRadius,hub.y))/tireRadius;
          float outboard=abs(rimPoint.x)-hub.x;
          vec3 baseRim=diffuseColor.rgb;
          float chroma=max(max(baseRim.r,baseRim.g),baseRim.b)-min(min(baseRim.r,baseRim.g),baseRim.b);
          float toolMarks=cos(radial*450.)*(1.-smoothstep(.002,.008,fwidth(radial)));
          if(radial<${limit} && ${shade} && radial>.085 && ${depth} && chroma<.035){
            float face=abs(dot(normal,normalize(vViewPosition)));
            vec3 silver=mix(vec3(.115,.134,.155),vec3(.36,.40,.45),smoothstep(.025,.64,baseRim.r));
            ${exposure==="bright" ? "silver*=.67;" : ""}
            ${exposure==="dark" ? "silver*=.64;" : ""}
            float coverage=${exposure==="bright" ? `1.-smoothstep(${limit}-.045,${limit},radial)` : "1."};
            vec3 machined=silver*(.69+.24*face+.07*toolMarks);
            diffuseColor.rgb=mix(baseRim,machined,coverage);
            metalnessFactor=mix(metalnessFactor,.82,coverage);
            roughnessFactor=mix(roughnessFactor,.29+.055*toolMarks,coverage);
            vec3 bounce=machined*(.18+.30*pow(1.-clamp(face,0.,1.),2.));
            totalEmissiveRadiance=mix(totalEmissiveRadiance,bounce,coverage);
          }
          #include <lights_physical_fragment>`);
      };
      m.needsUpdate=true;
      restore.push(()=>{m.onBeforeCompile=before;m.customProgramCacheKey=key;m.needsUpdate=true;});
    }
  });
  return ()=>restore.forEach(fn=>fn());
}
