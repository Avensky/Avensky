import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector2, Vector4, type MeshStandardMaterial } from "three";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useWorldStore } from "../../store/world/worldStore";
import { runoffField, runoffFor, waterNoise } from "../roadWater";
import { weatherSchedule } from "../weather";
import { weatherField } from "../weatherShader";

// Reuse standard lighting, shadows, sky reflections and the local rain history.
// Sample at road vertices so the fragment cost is independent of the map size.
function materialSettings() {
  const clock = { value: 0 }, flow = { value: 0 };
  const source = new Vector4(0,0,0,0), direction = new Vector2();
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const compile: MeshStandardMaterial["onBeforeCompile"] = shader => {
    shader.uniforms.spring = { value: source };
    shader.uniforms.downstream = { value: direction };
    shader.uniforms.roadClock = clock;
    shader.uniforms.flowClock = flow;
    shader.vertexShader = `
      uniform float roadClock;
      varying vec2 roadFace;
      varying float wet;
      varying vec4 drainage;
      ${weatherField}
    ` + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vec4 worldRoad = modelMatrix * instanceMatrix * vec4(position, 1.);
      vec2 street = worldRoad.xz;
      roadFace = vec2(worldRoad.y, max(normal.y,0.));
      vec3 grade = mat3(modelMatrix) * instanceMatrix[0].xyz;
      drainage = vec4(street, -grade.xz * grade.y / max(.001, dot(grade.xz,grade.xz)));
      wet = max(normal.y, 0.) * (conditionsAt(street, roadClock).x +
        conditionsAt(street, roadClock - 10.).x + conditionsAt(street, roadClock - 20.).x) / 3.;
    `);
    shader.fragmentShader = `
      varying float wet;
      varying vec4 drainage;
      varying vec2 roadFace;
      uniform float flowClock;
      uniform vec4 spring;
      uniform vec2 downstream;
      ${waterNoise}
      ${runoffField}
    ` + shader.fragmentShader
      .replace("#include <color_fragment>", `
        #include <color_fragment>
        float film = 0.;
        if (wet > .01) {
          vec2 p = drainage.xy;
          float slope = length(drainage.zw);
          vec2 down = drainage.zw / max(.001,slope);
          float drain = smoothstep(.012,.085,slope);
          vec2 warp = p + .31*sin(p.yx*1.74) + .075*sin(p.yx*5.6 + p*.68);
          float hollow = .59*sin(dot(warp,vec2(1.83,.51))) * cos(warp.y*1.31);
          hollow += .26*sin(dot(warp,vec2(-.72,2.82))) + .22*cos(warp.x*4.3+warp.y*3.8);
          hollow += .105*sin(dot(p,vec2(8.3,-9.7))) + .064*cos(warp.y*19.+warp.x*8.);
          float pool = smoothstep(.81,.93,hollow + wet*.60);
          float along = dot(p,down), across = dot(p,vec2(-down.y,down.x));
          float channel = across*12. + 1.32*sin(across*3.7+along*.41) + .46*sin(along*2.2);
          float pulse = sin(along*5. - flowClock*6.2831853 + 2.*sin(across*7.));
          float stream = smoothstep(.78,.98,sin(channel)) * smoothstep(-.34,.28,hollow);
          film = wet * mix(pool, stream*(.46+.30*pulse) + pool*.17, drain);
        }
        float depth = roadFace.y * runoffDepth(vec3(drainage.x,roadFace.x,drainage.y),spring,downstream);
        if (depth > .001) {
          float travel = dot(drainage.xy-spring.xz,downstream);
          float crossFlow = dot(drainage.xy-spring.xz,vec2(downstream.y,-downstream.x));
          float eddy = waterGrain(vec2(crossFlow*2., travel*1.7-flowClock*3.));
          float ripple = waterGrain(vec2(crossFlow*5.+eddy,travel*9.-flowClock*16.+eddy*3.));
          float foam = (1.-smoothstep(.4,3.6,travel))*(.35+.65*eddy);
          float glint = smoothstep(.62,.92,ripple)*(.2+.8*eddy);
          vec3 streamColor = mix(vec3(.024,.076,.09),vec3(.079,.18,.21),eddy);
          streamColor += vec3(.48,.63,.68)*(foam+glint*.52);
          diffuseColor.rgb = mix(diffuseColor.rgb,streamColor,depth*.82);
          film = max(film,depth);
        }
        diffuseColor.rgb *= 1. - .32 * wet - .16 * film;
        diffuseColor.rgb += vec3(.034,.05,.066) * film;
      `)
      .replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(mix(roughnessFactor, .26, wet), .065, film);
      `);
  };
  function setTime(seconds: number, fall: ReturnType<typeof runoffFor>) {
    if (fall) {
      source.set(fall.x,fall.y,fall.z,fall.halfWidth);
      direction.set(fall.dx,fall.dz);
    } else source.w = 0;
    clock.value = seconds % weatherSchedule;
    flow.value = reduced?.matches || usePreferencesStore.getState().reducedMotion ? 0 : seconds % 60;
  }
  return { setTime, compile };
}

export function WetPavement({surface,scanned}:{scanned?:boolean;surface?:MeshStandardMaterial["onBeforeCompile"]}={}) {
  const map = useWorldStore(s => s.map);
  const fall = useMemo(() => runoffFor(map), [map]);
  const { setTime, compile } = useMemo(() => materialSettings(), []);
  useFrame(() => {
    setTime(vehiclePresentationSeconds(useNetworkStore.getState().snapshot), fall);
  });
  const apply:MeshStandardMaterial["onBeforeCompile"]=(shader,renderer)=>{
    compile(shader,renderer);
    surface?.(shader,renderer);
  };
  return <meshStandardMaterial roughness={.9} metalness={.025} onBeforeCompile={apply}
    customProgramCacheKey={()=>scanned?"wet-asphalt-photo":surface?"wet-asphalt":"wet-pavement"}/>;
}
