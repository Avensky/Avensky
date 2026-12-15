import { daytimeSun, worldSun } from "../sunlight";
import { ShoreSpray } from "./ShoreSpray";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { registerCoastalWater } from "../rearSceneView";
import { useFrame, useThree } from "@react-three/fiber";
import { Color, DataTexture, DoubleSide, InstancedMesh, LinearFilter, LinearMipmapLinearFilter,
  Object3D, RedFormat, RepeatWrapping, type ShaderMaterial, UniformsLib, UniformsUtils, Vector3, Vector4 } from "three";
import { useFleetPoseReader, vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { HULLS } from "../../vehicles/hullDimensions";
import type { LayoutObject } from "../../worldBuilder/document/layoutDocument";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { auroraAt, auroraShader } from "../aurora";
import { nightAt } from "../nightSky";
import { weatherAt, weatherSchedule } from "../weather";
import { StormFlashContext } from "../stormFlash";
import { weatherField } from "../weatherShader";
import { reliefFor, shoreMask } from "../terrainWeather";
import { waterDatum } from "../visibility";
import { coastalWaterSegments, swells } from "../coastalWaves";
import { daylight, worldSkyLighting } from "../worldSkyLighting";

// One small repeating height field for capillary ripples and broken foam.
const sunsetSun=new Color("#ffc28b"), sunsetSea=new Color("#c79e90");

// Mipmaps suppress distant glints as the camera climbs above the harbor.
function rippleTexture() {
  const size = 128;
  const bytes = new Uint8Array(size * size * 4);
  let seed = 1781;
  for (let i = 0; i < bytes.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    bytes[i] = seed >>> 24;
  }
  const texture = new DataTexture(bytes, size, size);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.generateMipmaps = true;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const vertexShader = `
  #include <fog_pars_vertex>
  ${weatherField}
  uniform float weatherTime;
  uniform vec4 waves[${swells.length}];
  varying vec3 vWorld, vTint;
  varying vec2 vSlope;
  varying float vHeight, vRain;
  void main() {
    vec4 world = modelMatrix * instanceMatrix * vec4(position.x, 0., -position.y, 1.);
    vTint = instanceColor;
    vSlope = vec2(0.);
    vHeight = 0.;
    for (int i = 0; i < ${swells.length}; ++i) {
      vec4 wave = waves[i];
      float angle = dot(world.xz, wave.xy) + wave.w;
      vHeight += wave.z * sin(angle);
      vSlope += wave.xy * (wave.z * cos(angle));
    }
    vec3 localWeather = conditionsAt(world.xz, weatherTime);
    vRain = localWeather.x;
    vHeight *= localWeather.z;
    vSlope *= localWeather.z;
    world.y += vHeight;
    vWorld = world.xyz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const fragmentShader = `
  #include <fog_pars_fragment>
  uniform vec3 horizon, zenith, sun, strike, sunDirection;
  uniform float light, time, auroraPhase, auroraStrength, localRain, mist;
  ${auroraShader}
  uniform sampler2D ripples, shore;
  uniform vec4 coast;
  uniform int bayPortalCount;
  uniform bool sweetwaterBay;
  uniform vec4 bayPortalFrame[32], bayPortalSize[32];
  uniform vec4 vessel[2], motion[2];
  varying vec3 vWorld, vTint;
  varying vec2 vSlope;
  varying float vHeight, vRain;

  float wake(vec4 hull, vec4 travel, float noise) {
    // XY is the vessel center, ZW is the forward unit vector in the sea plane.
    vec2 relative = vWorld.xz - hull.xy;
    float aft = -dot(relative, hull.zw);
    float side = abs(dot(relative, vec2(hull.w, -hull.z)));
    float distanceBack = aft - travel.x;
    float run = travel.z * 15.;
    if (distanceBack < -2. * travel.x || distanceBack > run || side > travel.y + run) return 0.;
    // The bow and stern narrow below the deck. Follow the waterline
    // before opening out into two diverging trails behind the stern.
    float beam = travel.y * (1. - .72 * smoothstep(.3, 1., -aft / travel.x));
    float band = beam + max(distanceBack, 0.) * .32;
    float line = abs(side - band + noise * 2.6);
    float edge = 1. - smoothstep(.25, 3.1 + max(distanceBack, 0.) * .045, line);
    float wash = (1. - smoothstep(0., travel.y + 3., side)) *
      smoothstep(-1., 2., distanceBack) * (1. - smoothstep(0., run * .65, distanceBack));
    float fade = smoothstep(-2. * travel.x, -1.72 * travel.x, distanceBack) *
      (1. - smoothstep(0., run, distanceBack));
    return max(edge, wash) * fade * smoothstep(.5, 7., travel.z);
  }

  void main() {
    vec2 p = vWorld.xz;
    // Waves meet the outside of each sealed portal. Keep the navigable
    // water over deeply submerged roofs and remove water only inside a tube.
    if (bayPortalCount > 0 && p.x > -160. && p.x < 660. && p.y > 420. && p.y < 650.) {
      for(int i=0;i<32;i++){
        if(i>=bayPortalCount)break;
        vec4 frame=bayPortalFrame[i], size=bayPortalSize[i];
        vec2 d=p-frame.xy;
        float u=dot(d,frame.zw), v=dot(d,vec2(-frame.w,frame.z));
        float floorY=size.z+u*size.w;
        if(abs(u)<=size.x && abs(v)<=size.y && vWorld.y>floorY && vWorld.y<floorY+5.3)discard;
      }
    }
    vec3 view = normalize(cameraPosition - vWorld);
    vec3 a = texture2D(ripples, p / vec2(320., 145.) + time * vec2(-.0125, .004166667)).rgb - .5;
    vec3 b = texture2D(ripples, vec2(p.x + p.y, p.y - p.x) / vec2(88., 160.) - time * vec2(.025, .0125)).rgb - .5;
    vec3 c = texture2D(ripples, p / vec2(36., 14.) + time * vec2(.0125, -.025)).rgb - .5;
    vec2 slope = vSlope + (a.xy * .074 + b.xy * .05 + c.xy * .04) * (1. + vRain * .85);
    vec3 normal = normalize(vec3(-slope.x, 1., -slope.y));
    float grazing = 1. - clamp(dot(normal, view), 0., 1.);
    vec3 reflected = reflect(-view, normal);
    vec3 sky = mix(horizon, zenith, smoothstep(.0, .9, reflected.y));
    // Use each wave's reflected ray. No screen-space capture or extra pass.
    if (auroraStrength > .001 && reflected.y > .008)
      sky += auroraLight(reflected, auroraPhase) * auroraStrength;
    float lit = clamp(.5 + dot(vSlope, vec2(5., 9.)) + dot(slope, vec2(1., 2.)) + vHeight * .45, 0., 1.);
    float shoal = texture2D(shore, (vWorld.xz - coast.xy) * coast.z).r;
    vec3 seaColor = vTint;
    if (sweetwaterBay && gl_FrontFacing && abs(vWorld.y - vHeight - coast.w) < .1) {
      // Deep blue shipping channel and a greener fringe at the shoals.
      // Blend in world space so neighboring ocean tiles share one colour.
      vec2 deltaBay = (vWorld.xz - vec2(185., 815.)) / vec2(540., 875.);
      float bay = 1. - smoothstep(.32, 1., dot(deltaBay, deltaBay));
      vec3 channel = mix(vec3(.009, .037, .120), vec3(.035, .123, .132), shoal);
      seaColor = mix(vTint, channel, .81 * bay);
    }
    vec3 water = seaColor * light * mix(.22, 1.72, lit);
    water = mix(water, sky, .065 + .85 * pow(grazing, 5.));
    vec3 key = normalize(sunDirection);
    float spec = max(dot(reflected, key), 0.);
    water += sun * light * (pow(spec, 380.) * 3.5 + pow(spec, 38.) * .12);
    float noise = a.z + b.z * .72 + c.z * .42;
    float foam = smoothstep(.5, .76, vHeight + noise * .22) * .55;
    // Break only on rising crests at the mapped sea level. Keep the same
    // displacement as server buoyancy, including at the boundary of two tiles.
    float crest = smoothstep(.13, .46, vHeight + noise * .19);
    if (abs(vWorld.y - vHeight - coast.w) < .1)
      foam = max(foam, shoal * crest * (.68 + .32 * vRain));
    for (int i = 0; i < 2; ++i) {
      if (motion[i].z > .5) foam = max(foam, wake(vessel[i], motion[i], noise));
    }
    water = mix(water, sun * light, foam * smoothstep(-.54, .54, noise + .2));
    // Only the wave facets facing the bolt reflect its bright trail.
    if (strike.z > 0.) {
      vec3 toward = normalize(vec3(strike.x, 96., strike.y) - vWorld);
      float alignment = max(0., dot(toward, reflected));
      float trail = pow(alignment, 48.) + .35 * pow(alignment, 8.);
      water += vec3(.51, .68, 1.) * strike.z * (.07 + 1.25 * trail + .35 * foam);
    }
    // The distant water darkens under the approaching rain before it
    // reaches the viewer. Leave the near wake and underwater view intact.
    if (gl_FrontFacing) {
      vec2 delta = vWorld.xz - cameraPosition.xz;
      float farWater = smoothstep(36. * 36., 225. * 225., dot(delta, delta));
      water *= 1. - .43 * farWater * max(0., vRain - localRain);
      // Look down onto a low layer of mist from the viaduct or headland.
      float above = smoothstep(12., 40., cameraPosition.y - vWorld.y);
      water = mix(water, horizon, .65 * above * mist * farWater);
    } else {
      water = mix(water, vTint * .35, .74);
    }
    gl_FragColor = vec4(water, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

export function CoastalWater({ tiles }: { tiles: LayoutObject[] }) {
  const scene = useThree(state => state.scene);
  const flash = useContext(StormFlashContext);
  const mesh = useRef<InstancedMesh>(null);
  const material = useRef<ShaderMaterial>(null);
  const map = useWorldStore(s => s.map);
  const preset = map?.sky ?? "starry_night";
  const sweetwaterBay = map?.map_id === "binational_practice";
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  const moon = useMemo(() => {
    const sky = worldSkyLighting("starry_night");
    return { horizon: new Color(sky.horizon), zenith: new Color(sky.zenith), sun: new Color(sky.keyColor) };
  }, []);
  const readPose = useFleetPoseReader();
  const texture = useMemo(() => rippleTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);
  const level = useMemo(() => waterDatum(tiles) ?? 0, [tiles]);
  const coast = useMemo(() => {
    const {pixels, size, x, z, span} = shoreMask(reliefFor(map), level);
    const mask = new DataTexture(pixels, size, size, RedFormat);
    mask.magFilter = mask.minFilter = LinearFilter;
    mask.needsUpdate = true;
    return { mask, bounds: new Vector4(x, z, 1/span, level) };
  }, [map, level]);
  useEffect(() => () => coast.mask.dispose(), [coast]);
  const bayPortals=useMemo(()=>{
    const frames=Array.from({length:32},()=>new Vector4()), sizes=Array.from({length:32},()=>new Vector4());
    const rows=map?.authored_layout?.objects??[];
    const roofs=new Set(rows.filter(o=>/^south-bay-(tube|glass-run)-roof-/.test(o.id)).map(o=>o.id));
    let count=0;
    for(const o of rows){
      if(count===32||!/^south-bay-(tube|glass-run)-road-/.test(o.id)||!roofs.has(o.id.replace("-road-","-roof-")))continue;
      const part=o.parts[0],dy=(part.rise??0)*o.size[1], top=o.position[1]+(part.position[1]+part.size[1]/2)*o.size[1];
      // Only chords whose interior can intersect the local wave band.
      if(top-Math.abs(dy)/2>level+1.4 || top+Math.abs(dy)/2+5.3<level-1.4)continue;
      const a=o.yaw*Math.PI/180;
      frames[count].set(o.position[0],o.position[2],Math.cos(a),-Math.sin(a));
      sizes[count++].set(o.size[0]/2,o.size[2]/2,top,dy/o.size[0]);
    }
    return {frames,sizes,count};
  },[map,level]);
  const initialUniforms = useMemo(() => {
    const sky = worldSkyLighting(preset);
    return {
      ...UniformsUtils.clone(UniformsLib.fog),
      shore: { value: coast.mask }, coast: { value: coast.bounds },
      sweetwaterBay: { value: sweetwaterBay },
      bayPortalCount:{value:bayPortals.count},bayPortalFrame:{value:bayPortals.frames},bayPortalSize:{value:bayPortals.sizes},
      waves: { value: swells.map(w => new Vector4(w.kx, w.kz, w.amplitude, w.phase)) },
      strike: { value: new Vector3() },
      auroraPhase: { value: 0 }, auroraStrength: { value: 0 },
      localRain: { value: 0 }, mist: { value: 0 },
      time: { value: 0 }, weatherTime: { value: 0 }, ripples: { value: texture },
      horizon: { value: new Color(sky.horizon) }, zenith: { value: new Color(sky.zenith) },
      sunDirection: { value: new Vector3(...daytimeSun) }, sun: { value: new Color(sky.keyColor) }, light: { value: preset === "foggy_day" ? 1 : .13 },
      vessel: { value: [new Vector4(), new Vector4()] },
      motion: { value: [new Vector4(), new Vector4()] },
    };
  }, [preset, texture, coast, bayPortals, sweetwaterBay]);

  useLayoutEffect(() => {
    const surface = mesh.current!;
    const transform = new Object3D(), tint = new Color();
    tiles.forEach((tile, i) => {
      transform.position.fromArray(tile.position);
      transform.position.y += tile.size[1];
      transform.rotation.y = tile.yaw * Math.PI / 180;
      transform.scale.set(tile.size[0], 1, tile.size[2]);
      transform.updateMatrix();
      surface.setMatrixAt(i, transform.matrix);
      surface.setColorAt(i, tint.set(tile.color));
    });
    surface.instanceMatrix.needsUpdate = true;
    if (surface.instanceColor) surface.instanceColor.needsUpdate = true;
    surface.computeBoundingSphere();
    if (surface.boundingSphere) surface.boundingSphere.radius += 1;
    return registerCoastalWater(scene, surface);
  }, [scene, tiles]);

  useFrame(({ camera }) => {
    if (!material.current) return;
    const uniforms = material.current.uniforms as typeof initialUniforms;
    const snapshot = useNetworkStore.getState().snapshot;
    const seconds = vehiclePresentationSeconds(snapshot);
    const weather = weatherAt(seconds, camera.position.x, camera.position.z);
    const t = seconds % 240;
    const strike = flash?.current;
    uniforms.strike.value.set(strike?.x ?? 0, strike?.z ?? 0, strike?.level ?? 0);
    uniforms.weatherTime.value = seconds % weatherSchedule;
    uniforms.localRain.value = weather.rain;
    uniforms.mist.value = weather.fog * (1 - weather.rain);
    const night = nightAt(preset, map?.map_id, seconds);
    uniforms.light.value = (1 - .87 * night) * (1 - .48 * weather.cloud);
    daylight(uniforms.horizon.value, weather.cloud, uniforms.zenith.value);
    const sun = worldSun(map, seconds, weather.cloud, night);
    uniforms.sunDirection.value.fromArray(sun.direction);
    const glow = sun.warmth;
    uniforms.sun.value.set(worldSkyLighting(preset).keyColor).lerp(sunsetSun,glow);
    uniforms.horizon.value.lerp(sunsetSea,.62*glow);
    uniforms.auroraStrength.value = 0;
    if (night > 0) {
      const sky = worldSkyLighting("starry_night");
      moon.horizon.set(sky.horizon).multiplyScalar(1 - .55 * weather.cloud);
      moon.zenith.set(sky.zenith).multiplyScalar(1 - .64 * weather.cloud);
      uniforms.horizon.value.lerp(moon.horizon, night);
      uniforms.zenith.value.lerp(moon.zenith, night);
      uniforms.sun.value.lerp(moon.sun, night);
      const band = auroraAt(seconds, camera.position.x, camera.position.z);
      uniforms.auroraPhase.value = reduced?.matches || usePreferencesStore.getState().reducedMotion ? 0 : band.time;
      uniforms.auroraStrength.value = band.intensity * night * .72;
    }
    uniforms.time.value = t;
    for (let i = 0; i < swells.length; i++) {
      uniforms.waves.value[i].w = swells[i].phase - t * swells[i].omega;
    }
    // Limit wake shading to the two closest moving boats. An empty slot has zero speed.
    const motion = uniforms.motion.value;
    for (const slot of motion) slot.set(0, 0, 0, Number.MAX_SAFE_INTEGER);
    if (!snapshot) return;
    for (const entity of snapshot.entities) {
      const hull = entity.vehicle_id && HULLS[entity.vehicle_id];
      if (!hull || entity.speed <= .5 || entity.health?.defeated) continue;
      const pose = readPose(entity.id) ?? entity;
      const [x, , z] = pose.position;
      const distance = (camera.position.x - x) ** 2 + (camera.position.z - z) ** 2;
      const slot = motion[0].w > motion[1].w ? 0 : 1;
      if (distance >= motion[slot].w) continue;
      const [qx, qy, qz, qw] = pose.rotation;
      const dx = 2 * (qx * qz + qw * qy), dz = 1 - 2 * (qx * qx + qy * qy);
      const sign = (pose.gear < 0 ? -1 : 1) / Math.max(.001, Math.hypot(dx, dz));
      uniforms.vessel.value[slot].set(x, z, sign * dx, sign * dz);
      motion[slot].set(hull.length / 2, hull.waterlineBeam / 2, pose.speed, distance);
    }
  });
  // A single draw with a bounded vertex budget across the complete authored sea.
  const segments = coastalWaterSegments(tiles.length);
  return <><ShoreSpray level={level} /><instancedMesh key={tiles.length} name="coastal-water" ref={mesh} args={[undefined, undefined, tiles.length]}>
    <planeGeometry args={[1, 1, segments, segments]} />
    <shaderMaterial ref={material} uniforms={initialUniforms} vertexShader={vertexShader} fragmentShader={fragmentShader}
      side={DoubleSide} fog />
  </instancedMesh></>;
}
