import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, DataTexture, DoubleSide, FloatType, Mesh, RedFormat, ShaderMaterial, UniformsLib, UniformsUtils } from "three";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import type { LayoutObject } from "../../worldBuilder/document/layoutDocument";
import { buildShoreBreak, shoreBreakVertex, shoreBreakFragment, shoreSeaState } from "../shoreBreak";
import { swellHeight } from "../coastalWaves";
import { pacificSunset } from "../pacificSunset";
import { daylight } from "../worldSkyLighting";

export function ShoreBreak({ objects }: { objects: LayoutObject[] }) {
  const mesh = useRef<Mesh>(null);
  const quality = useRenderSettingsStore(s => s.cityQuality);
  const reduced = useMemo(() => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  const { geometry, knots, level } = useMemo(() => buildShoreBreak(objects), [objects]);
  const surface = useMemo(() => {
    const heights = new Float32Array(Math.max(1,knots.length));
    const texture = new DataTexture(heights,heights.length,1,RedFormat,FloatType);
    texture.needsUpdate = true;
    function update(seconds: number) {
      for (let i=0; i<knots.length; i++) heights[i]=swellHeight(knots[i][0],knots[i][1],seconds);
      texture.needsUpdate = true;
    }
    return { texture, update };
  }, [knots]);
  const last = useRef(NaN);
  useEffect(() => () => surface.texture.dispose(), [surface]);
  const material = useMemo(() => new ShaderMaterial({ vertexShader: shoreBreakVertex, fragmentShader: shoreBreakFragment, transparent: true,
    depthWrite: false, side: DoubleSide, forceSinglePass: true, fog: true,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), horizon: {value:new Color()}, light:{value:1},
      waterLevel:{value:level}, surfTime:{value:0}, amplitude:{value:.58}, runup:{value:1.65}, surfWater:{value:surface.texture} },
  }), [level,surface]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  const sunset = useMemo(() => new Color("#c79e90"), []);
  useFrame(({ camera }) => {
    if (!mesh.current) return;
    const {x,y,z} = camera.position;
    const reach = quality === "fast" ? 275 : 460;
    mesh.current.visible = y > level - 1.5 && (x+1095)**2 + y*y + (z+2016)**2 < reach*reach;
    if (!mesh.current.visible) return;
    const t = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const u = (mesh.current.material as ShaderMaterial).uniforms, state = shoreSeaState(t);
    u.surfTime.value = reduced?.matches || usePreferencesStore.getState().reducedMotion ? 0 : t;
    u.amplitude.value = state.amplitude; u.runup.value = state.runup;
    u.light.value = 1-.52*state.cloud;
    daylight(u.horizon.value,state.cloud);
    u.horizon.value.lerp(sunset,.62*pacificSunset("mini_san_diego",t)*(1-state.cloud));
    if (t !== last.current) {
      surface.update(t);
      last.current = t;
    }
  });
  return geometry.index?.count ? <mesh ref={mesh} name="la-jolla-shores-breaking-surf" geometry={geometry}
    material={material} raycast={() => {}} /> : null;
}
