import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Color, Fog, type Points, type BufferGeometry, type PointsMaterial, type Group, type DirectionalLight, type HemisphereLight } from "three";
import { daylight, skyReflectionMap, worldSkyLighting } from "./worldSkyLighting";
import type { WorldSkyPreset } from "../store/world/worldStore";
import {useWorldStore} from "../store/world/worldStore";
import { useNetworkStore } from "../store/session/networkStore";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { weatherAt, weatherPeriod } from "./weather";
import { rainCover } from "./rainCover";
import { StormLightning } from "./StormLightning";
import { WeatherSky } from "./WeatherSky";
import { WorldRain, type RainMesh } from "./WorldRain";
import { waterSurfaceAt, isWaterRegion } from '../worldBuilder/generation/waterRegions';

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

function NightStars() {
  const points = useRef<Points<BufferGeometry, PointsMaterial>>(null);
  useFrame(({ camera }) => {
    if (!points.current) return;
    points.current.position.copy(camera.position);
    const time = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const { cloud, fog } = weatherAt(time, camera.position.x, camera.position.z);
    points.current.material.opacity = (1 - cloud) * (1 - fog);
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
  const map = useWorldStore(s => s.map);
  const layoutObjects = map?.authored_layout?.objects;
  const sheltered = useMemo(() => rainCover(map), [map]);
  const submergedRef = useRef(false);
  const heavens = useRef<Group>(null);
  const precipitation = useRef<RainMesh>(null);
  const key = useRef<DirectionalLight>(null);
  const ambient = useRef<HemisphereLight>(null);
  const waters = useMemo(() => layoutObjects?.filter(isWaterRegion) ?? [], [layoutObjects]);
  const surfaceFog=useMemo(()=>new Fog(sky.horizon,sky.fogNear,sky.fogFar),[sky]);
  const underwaterFog=useMemo(()=>new Fog('#113744',4,110),[]);
  const underwaterColor=useMemo(()=>new Color('#113744'),[]);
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
  useFrame(({ camera, scene }) => {
    const time = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const { x, y, z } = camera.position;
    const weather = weatherAt(time, x, z);
    const water = waterSurfaceAt(waters, x, z, time);
    const submerged = water !== null && y < water - .25;
    submergedRef.current = submerged;
    if (heavens.current) heavens.current.visible = !submerged;
    const field = precipitation.current;
    if (field) {
      field.visible = !submerged && weather.rain > 0 && !sheltered(x, y, z);
      if (field.visible) {
        field.material.uniforms.seconds.value = time % weatherPeriod;
        field.material.uniforms.wind.value.set(weather.windX, weather.windZ);
        field.material.uniforms.rain.value = weather.rain;
      }
    }
    if (key.current) key.current.intensity = sky.keyIntensity * (1 - weather.cloud * .78);
    if (ambient.current) ambient.current.intensity = sky.ambient * (1 - weather.cloud * .28);
    scene.environmentIntensity = (day ? .72 : 1) * (1 - weather.cloud * .42);
    scene.fog = submerged ? underwaterFog : surfaceFog;
    scene.background = submerged ? underwaterColor : skyColor;
    if (!submerged) {
      const density = weather.fog;
      scene.fog.near = sky.fogNear * (1 - density) + 12 * density;
      scene.fog.far = sky.fogFar * (1 - density) + 145 * density;
      if (day) daylight(scene.fog.color, weather.cloud);
      else scene.fog.color.set(sky.horizon).multiplyScalar(1 - .55 * weather.cloud);
      scene.background.copy(scene.fog.color);
    }
  });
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
    <group ref={heavens}>{day ? <WeatherSky /> : <NightStars />}</group>
    <WorldRain rainRef={precipitation} />
    <StormLightning submerged={submergedRef} />
    <hemisphereLight ref={ambient} args={[sky.skyLight, sky.groundLight, sky.ambient]} />
    <directionalLight ref={key} color={sky.keyColor} intensity={sky.keyIntensity}
      position={[-120, 180, -80]} castShadow={shadows} />
  </>;
}
