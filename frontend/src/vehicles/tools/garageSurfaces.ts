import { Vector4, type MeshStandardMaterial } from "three";
import { CLEAR_LAMP_OPACITY } from "./fleetFinish.ts";
import dimensions from "../tuning/dimensions.json" with {type:"json"};

// Right/left X, height above the tire floor, Z. Derived from roadLensGeometry
// without pulling the full light meshes into the vehicle browser.
const lamps:Record<string,number[]> = {"ae86":[0.486,-0.544,0.558,1.8455],
"brz":[0.563,-0.5715,0.598,1.8555],
"camaro":[0.5785,-0.6245,0.727,2.035],
"supra":[0.5025,-0.5025,0.606,1.8965],
"mini":[0.6195,-0.6195,0.76,1.5785],
"sierra":[0.8,-0.8,1.031,2.6515],
"landcruiser":[0.619,-0.629,1.02,2.2585],
"fortuner":[0.6345,-0.6315,1.019,2.047],
"cx30":[0.654,-0.655,0.782,1.8385],
"enforcer":[0.7475,-0.748,0.556,1.733],
"interceptor":[0.5385,-0.5385,0.442,1.912],
"charger70":[0.6015,-0.601,0.631,2.4135],
"skyline34":[0.5465,-0.546,0.637,2.042],
"timecar":[0.532,-0.531,0.571,2.0435]};

// Trim, glass and the Charger's detailed body each combine unrelated parts.
// Apply a procedural finish in local space without cloning shared buffers.
export function garageSurfaces(material:MeshStandardMaterial, model:string, layer:"glass"|"trim"|"blower") {
  const mount=lamps[model];
  const fit=dimensions[model as keyof typeof dimensions];
  if(!mount || !fit || model==="ae86")return;
  const previous=material.onBeforeCompile;
  const key=material.customProgramCacheKey();
  const radius=model==="sierra"?.435:model==="landcruiser"||model==="fortuner"?.39:.345;
  material.customProgramCacheKey=()=>key+"-garage-surface-"+layer;
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.uniforms.opticalCenter={value:new Vector4().fromArray(mount)};
    shader.uniforms.axleCenters={value:new Vector4(fit.front.track/2,fit.front.z,fit.rear.track/2,fit.rear.z)};
    shader.uniforms.surfaceFit={value:new Vector4(radius,model==="charger70"?1:0,model==="sierra"?1:0,model==="landcruiser"?1:0)};
    shader.vertexShader="varying vec3 surfacePoint;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      surfacePoint=position;
    `);
    const glass=layer==="glass";
    const detail=layer==="blower";
    if (glass) shader.uniforms.frontCoverOpacity = { value: model === "brz" ? .16 : CLEAR_LAMP_OPACITY };
    shader.fragmentShader=`
      varying vec3 surfacePoint;
      uniform vec4 opticalCenter, axleCenters, surfaceFit;
      ${glass ? "uniform float frontCoverOpacity;" : ""}
    `+shader.fragmentShader.replace("#include <lights_physical_fragment>",`
      vec3 sp=surfacePoint;
      vec3 rgb=diffuseColor.rgb;
      #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
        rgb=vColor.rgb;
      #endif
      float spread=max(max(rgb.r,rgb.g),rgb.b)-min(min(rgb.r,rgb.g),rgb.b);
      float grain=fract(sin(dot(floor(sp*460.0),vec3(12.98,78.23,39.42)))*43758.54);
      ${glass?`
        float lx=sp.x>0.0 ? opticalCenter.x : opticalCenter.y;
        vec3 lamp=sp-vec3(lx,opticalCenter.zw);
        if(abs(lamp.x)<.34 && abs(lamp.y)<.20 && abs(lamp.z)<.32 && spread<.15) {
          diffuseColor=vec4(.70,.82,.91,frontCoverOpacity);
          metalnessFactor=0.0;
          roughnessFactor=.09;
          totalEmissiveRadiance=vec3(.008,.012,.018);
        }`:`
        ${detail?"sp.y+=.71076;":""}
        if(surfaceFit.y>.5 && abs(sp.x)<.39 && sp.y>.83 && sp.y<1.27 &&
           sp.z>.97 && sp.z<2.25 && spread<.025 && rgb.r>.72) {
          vec3 casting=sp.y<.99 ? vec3(.068,.078,.09) : vec3(.20,.23,.26);
          diffuseColor.rgb=casting*(.92+.16*grain);
          metalnessFactor=.78;
          roughnessFactor=.27+.1*grain;
          totalEmissiveRadiance=diffuseColor.rgb*.21;
        }
        // The simplified Charger bakes the grille, bumpers and surround into
        // the same neutral sample. Keep chrome on the lip and recess the face.
        if(surfaceFit.y>.5 && sp.z>2.34 && sp.y>.26 && sp.y<.93 &&
           abs(sp.x)<.98 && spread<.02 && rgb.r>.74) {
          bool face=sp.y>.525 && sp.y<.80 && abs(sp.x)<.855 && sp.z<2.585;
          float slat=.5+.5*cos(sp.y*325.);
          diffuseColor.rgb=face ? vec3(.023,.026,.03)*(.54+.64*slat) : vec3(.25,.28,.315)*(.93+.12*grain);
          metalnessFactor=face ? .48 : .84;
          roughnessFactor=face ? .48 : .24;
          totalEmissiveRadiance=diffuseColor.rgb*.19;
        }
        ${detail?"":`
        vec2 axle=sp.z>0.0 ? axleCenters.xy : axleCenters.zw;
        float r=length(sp.yz-vec2(surfaceFit.x,axle.y))/surfaceFit.x;
        if(abs(abs(sp.x)-axle.x)<.16 && spread<.012) {
          if(r<.64 && (rgb.r>.76 || (surfaceFit.w>.5 && abs(rgb.r-.502)<.01) ||
             (surfaceFit.z>.5 && rgb.r<.005 && abs(sp.x)>.91))) {
            vec3 alloy=surfaceFit.z>.5 ? vec3(.16,.19,.23) : vec3(.39,.435,.48);
            float facing=abs(dot(normal,normalize(vViewPosition)));
            float lip=smoothstep(.51,.56,r);
            float cut=.5+.5*cos(r*282.0)*(1.0-smoothstep(.003,.016,fwidth(r)));
            float turning=.68+.24*facing+.14*cut+.12*grain;
            diffuseColor.rgb=mix(alloy,vec3(.52,.56,.61),lip)*turning;
            diffuseColor.rgb*=mix(.53,1.,smoothstep(.12,.17,r));
            roughnessFactor=.31+.09*grain-.13*lip;
            metalnessFactor=.79;
            totalEmissiveRadiance=diffuseColor.rgb*(.15+.33*pow(1.-facing,2.)+.08*lip);
          } else if(r>.74 && r<1.01 && rgb.r>.97) {
            diffuseColor.rgb=vec3(.012,.014,.017);
            roughnessFactor=.84+.1*grain;
            metalnessFactor=0.0;
            totalEmissiveRadiance=vec3(.003);
          }
        }`}
      `}
      #include <lights_physical_fragment>
    `);
  };
}
