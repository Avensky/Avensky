import { scenicSunWorld, worldSun } from "./sunlight";
import { WorldSunFlare } from "./WorldSunFlare";
import { usesCityDetail } from "./cityWorlds";
import { threeCityRanges } from "./threeCityStreaming";
import { resolveCityViewDistance } from "./cityViewDistance";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import { SoftGroundScene } from "./SoftGroundScene";
import { StormWorks } from "./StormWorksScene";
import { useContext, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Color, Fog, Vector3, type Points, type BufferGeometry, type PointsMaterial, type Group, type DirectionalLight, type HemisphereLight } from "three";
import { daylight, skyReflectionMap, worldSkyLighting } from "./worldSkyLighting";
import type { WorldSkyPreset } from "../store/world/worldStore";
import {useWorldStore} from "../store/world/worldStore";
import { useNetworkStore } from "../store/session/networkStore";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { weatherAt, weatherPeriod } from "./weather";
import { WeatherAmbience } from "../audio/weatherAmbience";
import { StormFlash, StormFlashContext } from "./stormFlash";
import { StormLightning } from "./StormLightning";
import { AuroraSky } from "./AuroraSky";
import { nightAt } from "./nightSky";
import { LandTornado } from "./LandTornado";
import { surfaceWeatherAt, tornadoSite } from "./tornadoTrack";
import { Waterspout } from "./Waterspout";
import { WeatherSky } from "./WeatherSky";
import { runoffFor, waterfallMist } from "./roadWater";
import { visibilityAt, waterDatum } from "./visibility";
import { WorldRain, type RainMesh } from "./WorldRain";
import { cameraWater, isWaterRegion } from '../worldBuilder/generation/waterRegions';

// A fixed celestial sphere gives every client the same stars, including late joins.
const positions = new Float32Array(1200 * 3);
const colors = new Float32Array(positions.length);
let seed = 0x4156454e;
function sample() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
for (let i = 0; i < positions.length; i += 3) {
  const y = sample(), azimuth = sample() * Math.PI * 2;
  const ring = Math.sqrt(1 - y * y), brightness = .22 + .76 * sample() ** 2;
  positions.set([700 * ring * Math.cos(azimuth), 700 * y, 700 * ring * Math.sin(azimuth)], i);
  colors.set([brightness * .82, brightness * .9, brightness], i);
}

const ignoreStarHits = () => {};

function NightStars({ night }: { night: RefObject<number> }) {
  const points = useRef<Points<BufferGeometry, PointsMaterial>>(null);
  useFrame(({ camera }) => {
    if (!points.current) return;
    points.current.visible = night.current > 0;
    if (!points.current.visible) return;
    points.current.position.copy(camera.position);
    const time = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const { cloud, fog } = weatherAt(time, camera.position.x, camera.position.z);
    points.current.material.opacity = night.current * (1 - cloud) * (1 - fog);
  });
  return <points ref={points} name="world-stars" raycast={ignoreStarHits} frustumCulled={false} renderOrder={-100}>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      <bufferAttribute attach="attributes-color" args={[colors, 3]} />
    </bufferGeometry>
    <pointsMaterial transparent vertexColors size={1.25} sizeAttenuation={false} fog={false} depthWrite={false} toneMapped={false} />
  </points>;
}

export function WorldAtmosphere({ preset, shadows, detailedReflections }: { preset: WorldSkyPreset; shadows: boolean; detailedReflections: boolean }) {
  const getScene = useThree(s => s.get), invalidate = useThree(s => s.invalidate);
  const sky = worldSkyLighting(preset);
  const day = preset === "foggy_day";
  const night = useRef(day ? 0 : 1);
  const afterDark = worldSkyLighting("starry_night");
  const moon = useMemo(() => ({
    horizon: new Color(afterDark.horizon), sky: new Color(afterDark.skyLight),
    ground: new Color(afterDark.groundLight), key: new Color(afterDark.keyColor),
  }), [afterDark]);
  const map = useWorldStore(s => s.map);
  const quality = useRenderSettingsStore(s => s.cityQuality);
  const viewDistance = useRenderSettingsStore(s => s.cityViewDistance);
  const touch = useMemo(() => window.matchMedia?.("(pointer: coarse)")?.matches ?? false, []);
  const geographicShadows = shadows && scenicSunWorld(map);
  const economicalShadows = touch || quality === "fast";
  const shadowSize = geographicShadows ? (economicalShadows ? 512 : 1024) : 0;
  const shadowExtent = economicalShadows ? 42 : 68;
  // A texel-sized normal offset keeps shallow river banks and coastal shelves
  // from shadowing themselves. Preserve the established city rig's bias.
  const shadowNormalBias = shadowSize && map?.map_id !== "mini_san_diego"
    ? shadowExtent * 2 / shadowSize : .045;
  const shadowFollow = useRef({
    side: new Vector3(), up: new Vector3(), ahead: new Vector3(), lastEye: new Vector3(), next: -Infinity,
  });
  const distance = resolveCityViewDistance(quality, viewDistance);
  const auto = viewDistance === "auto";
  const skyline = usesCityDetail(map?.map_id)
    ? threeCityRanges(distance,auto,touch,map?.map_id,false,!!map?.regionalLand).skyline : undefined;
  const aerialRange = map?.map_id==="binational_practice" && auto
    ? threeCityRanges(distance,auto,touch,map.map_id,true,!!map.regionalLand).skyline : undefined;
  const layoutObjects = map?.authored_layout?.objects;
  const localFlash = useRef(new StormFlash());
  const flash = useContext(StormFlashContext) ?? localFlash;
  const thunderGain = useRef(1);
  const submergedRef = useRef(false);
  const sunlight = useRef(worldSun(map, 0, 0, day ? 0 : 1));
  const sunTransmission = useRef(0);
  const heavens = useRef<Group>(null);
  const precipitation = useRef<RainMesh>(null);
  const key = useRef<DirectionalLight>(null);
  const ambient = useRef<HemisphereLight>(null);
  useLayoutEffect(() => {
    if (!shadowSize || !key.current) return;
    const shadow = key.current.shadow;
    shadow.mapSize.set(shadowSize, shadowSize);
    Object.assign(shadow.camera, {
      left: -shadowExtent, right: shadowExtent, top: shadowExtent, bottom: -shadowExtent, near: 1, far: 490,
    });
    shadow.camera.updateProjectionMatrix();
    shadow.bias = -.00012;
    shadow.normalBias = shadowNormalBias;
    shadow.autoUpdate = false;
    shadowFollow.current.next = -Infinity;
  }, [shadowSize, shadowExtent, shadowNormalBias]);
  const waters = useMemo(() => layoutObjects?.filter(isWaterRegion) ?? [], [layoutObjects]);
  const { submergedAt } = useMemo(() => cameraWater(map), [map]);
  const fall = useMemo(() => runoffFor(map), [map]);
  const datum = useMemo(() => waterDatum(waters), [waters]);
  const visibility = useRef<ReturnType<typeof visibilityAt> | null>(null);
  const surfaceFog=useMemo(()=>new Fog(sky.horizon,sky.fogNear,sky.fogFar),[sky]);
  const underwaterFog=useMemo(()=>new Fog('#113744',4,110),[]);
  const shelfLight=useMemo(()=>new Color('#82d7d0'),[]);
  const shelfFill=useMemo(()=>new Color('#66b9be'),[]);
  const underwaterColor=useMemo(()=>new Color('#113744'),[]);
  const amber=useMemo(()=>new Color("#ffba80"),[]);
  const warmFill=useMemo(()=>new Color("#e6d0b6"),[]);
  const mist=useMemo(()=>new Color("#dcb3a0"),[]);
  const skyColor=useMemo(()=>new Color(sky.horizon),[sky]);
  useLayoutEffect(() => {
    const { scene, gl } = getScene();
    const background = scene.background, fog = scene.fog;
    const exposure = gl.toneMappingExposure;
    scene.background = skyColor;
    scene.fog = surfaceFog;
    gl.toneMappingExposure = day ? 0.84 : 1;
    invalidate();
    return () => { scene.background = background; scene.fog = fog; gl.toneMappingExposure = exposure; invalidate(); };
  }, [getScene, invalidate, sky, day, skyColor, surfaceFog]);
  // Sample submersion before the strike. Read that same frame’s pulse before
  // the sky and water shaders run, including the first frame above the waves.
  useFrame(({ camera }) => {
    const { x, y, z } = camera.position;
    submergedRef.current = submergedAt(x, y, z, vehiclePresentationSeconds(useNetworkStore.getState().snapshot));
  }, -.3);
  useFrame(({ camera, scene, gl, clock }) => {
    const time = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const { x, z } = camera.position;
    const weather = surfaceWeatherAt(tornadoSite(map), time, x, z, camera.position.y, map);
    const dim = night.current = nightAt(preset, map?.map_id, time);
    const blend = (from: number, to: number) => from + (to - from) * dim;
    const submerged = submergedRef.current;
    const pulse = flash.current.level;
    const sunState = sunlight.current = worldSun(map, time, weather.cloud, dim);
    const { sunset, warmth } = sunState;
    if (heavens.current) heavens.current.visible = !submerged;
    const field = precipitation.current;
    if (field) {
      field.visible = !submerged && weather.rain > 0;
      if (field.visible) {
        field.material.uniforms.seconds.value = time % weatherPeriod;
        field.material.uniforms.wind.value.set(weather.windX, weather.windZ);
        field.material.uniforms.rain.value = weather.rain;
      }
    }
    if (key.current) {
      const light = key.current;
      const sun = light.position.fromArray(sunState.direction);
      light.userData.sunlight = sunState;
      if (shadowSize) {
        const focus = light.target.position;
        const follow = shadowFollow.current;
        if (gl.shadowMap.enabled && (clock.elapsedTime >= follow.next || follow.lastEye.distanceToSquared(camera.position) > 324)) {
          const {side, up, ahead} = follow;
          camera.getWorldDirection(ahead);
          ahead.y = 0;
          focus.copy(camera.position).addScaledVector(ahead, 15);
          // Round only along the shadow texture axes so stationary façades keep their texels as the driver moves.
          side.set(sun.z, 0, -sun.x).normalize();
          up.crossVectors(sun, side);
          const texel = shadowExtent * 2 / shadowSize;
          const sx = side.dot(focus), sy = up.dot(focus);
          focus.addScaledVector(side, Math.round(sx / texel) * texel - sx);
          focus.addScaledVector(up, Math.round(sy / texel) * texel - sy);
          light.target.updateMatrixWorld();
          light.shadow.needsUpdate = true;
          follow.next = clock.elapsedTime + (economicalShadows ? .18 : .09);
          follow.lastEye.copy(camera.position);
        }
        sun.multiplyScalar(230).add(focus);
        light.shadow.intensity = .88 - .55 * weather.cloud;
      } else sun.multiplyScalar(230);
      key.current.color.set(sky.keyColor).lerp(amber,warmth).lerp(moon.key, dim);
      key.current.intensity = blend(sky.keyIntensity, afterDark.keyIntensity) * (1 + .12 * warmth) * (1 - weather.cloud * .78) + pulse * 1.45;
    }
    if (ambient.current) {
      ambient.current.color.set(sky.skyLight).lerp(warmFill, .24 * warmth).lerp(moon.sky, dim);
      ambient.current.groundColor.set(sky.groundLight).lerp(moon.ground, dim);
      ambient.current.intensity = blend(sky.ambient, afterDark.ambient) * (1 - .12 * warmth) * (1 - weather.cloud * .28) + pulse * 1.1;
    }
    // Dim the existing reflection texture without rebuilding it at twilight.
    scene.environmentIntensity = (day ? blend(.72, .085) : 1) * (1 - .18 * warmth) * (1 - weather.cloud * .42) + pulse * .55;
    scene.fog = submerged ? underwaterFog : surfaceFog;
    scene.background = submerged ? underwaterColor : skyColor;
    if (submerged && map?.map_id === "mini_san_diego") {
      // Even a shallow water column scatters a low Pacific sun. Tint the
      // actual lights so the fish, canopy and seabed share the same water.
      const clarity = 1 - .48 * weather.cloud - .28 * weather.rain;
      scene.fog.near = .65;
      scene.fog.far = 13 + 23 * clarity;
      underwaterColor.set("#36888b").multiplyScalar((.63 + .37 * clarity) * (1 - .88 * dim));
      scene.fog.color.copy(underwaterColor);
      if (key.current) key.current.color.multiply(shelfLight);
      if (ambient.current) {
        ambient.current.color.multiply(shelfFill);
        ambient.current.groundColor.multiply(shelfFill);
      }
      scene.environmentIntensity *= .48;
    } else if (submerged) {
      scene.fog.near = 4;
      scene.fog.far = 110;
      underwaterColor.set("#113744");
      scene.fog.color.copy(underwaterColor);
    }
    if (!submerged) {
      const reach = skyline && aerialRange ? skyline + (aerialRange-skyline)*Math.min(1,Math.max(0,(camera.position.y-320)/130)) : skyline;
      visibility.current = visibilityAt(camera.position.y, datum, weather,
        reach ? reach * .24 : blend(sky.fogNear, afterDark.fogNear), reach ?? blend(sky.fogFar, afterDark.fogFar), weather.basin,
        waterfallMist(fall, x, camera.position.y, z, weather));
      scene.fog.near = visibility.current.near;
      scene.fog.far = visibility.current.far;
      daylight(scene.fog.color, weather.cloud);
      moon.horizon.set(afterDark.horizon).multiplyScalar(1 - .55 * weather.cloud);
      scene.fog.color.lerp(mist,sunset*.74*(1-weather.cloud)).lerp(moon.horizon, dim).addScalar(pulse * blend(.055, .016));
      scene.background.copy(scene.fog.color);
    }
  }, -.1);
  useLayoutEffect(() => {
    const { scene } = getScene();
    const previous = scene.environment, intensity = scene.environmentIntensity, rotation = scene.environmentRotation.clone();
    const texture = skyReflectionMap(preset, detailedReflections);
    scene.environment = texture;
    scene.environmentIntensity = day ? 0.72 : 1;
    scene.environmentRotation.set(0, 0, 0);
    invalidate();
    return () => {
      scene.environment = previous;
      scene.environmentIntensity = intensity;
      scene.environmentRotation.copy(rotation);
      texture.dispose();
      invalidate();
    };
  }, [getScene, invalidate, preset, detailedReflections, day]);
  return <>
    <group ref={heavens}>
      <WeatherSky flash={flash} night={night} visibility={visibility} sun={sunlight} sunTransmissionRef={sunTransmission} />
      <WorldSunFlare sun={sunlight} submerged={submergedRef} transmission={sunTransmission} />
      {(!day || map?.map_id === "harbor_loop") && <>
        <NightStars night={night} />
        <AuroraSky night={night} />
      </>}
      <LandTornado />
      <Waterspout />
    </group>
    <StormWorks />
    <SoftGroundScene />
    <WorldRain rainRef={precipitation} />
    <WeatherAmbience submerged={submergedRef} thunderGain={thunderGain} />
    <StormLightning submerged={submergedRef} flash={flash} thunderGain={thunderGain} />
    <hemisphereLight ref={ambient} args={[sky.skyLight, sky.groundLight, sky.ambient]} />
    <directionalLight key={shadowSize} name={shadowSize ? "geographic-sun" : "world-sun"} ref={key} color={sky.keyColor} intensity={sky.keyIntensity}
      position={[-120, 180, -80]} castShadow={shadows} />
  </>;
}
