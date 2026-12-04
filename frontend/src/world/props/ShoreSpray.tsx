import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferAttribute, BufferGeometry, type Points } from "three";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { swellHeight } from "../coastalWaves";
import { breakers } from "../landscapeWeather";
import { nightAt } from "../nightSky";
import { reliefFor } from "../terrainWeather";
import { surfaceWeatherAt, tornadoSite } from "../tornadoTrack";
import { smooth } from "../weather";

const capacity = 24 * 36;
const vertexShader = `
  attribute float strength;
  varying float alpha;
  void main() {
    vec4 eye = modelViewMatrix * vec4(position, 1.);
    alpha = strength;
    gl_PointSize = clamp(188. / max(1., -eye.z), 1., 18.);
    gl_Position = projectionMatrix * eye;
  }`;
const fragmentShader = `
  varying float alpha;
  void main() {
    float edge = 1. - smoothstep(.05,.5,length(gl_PointCoord-.5));
    gl_FragColor = vec4(.78,.90,1.,alpha * edge);
    #include <colorspace_fragment>
  }`;

export function ShoreSpray({ level }: { level: number }) {
  const ref = useRef<Points>(null);
  const map = useWorldStore(s => s.map);
  const sites = useMemo(() => breakers(reliefFor(map), level,
    map?.authored_layout?.objects ?? []), [map, level]);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(3*capacity),3));
    g.setAttribute("strength", new BufferAttribute(new Float32Array(capacity),1));
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(),[geometry]);
  useFrame(({camera}) => {
    if (!ref.current || !map) return;
    ref.current.visible = false;
    if (reduced?.matches || usePreferencesStore.getState().reducedMotion || camera.position.y < level) return;
    const t = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const light = 1 - .84*nightAt(map.sky ?? "starry_night", map.map_id, t);
    const {position, strength} = ref.current.geometry.attributes;
    let count = 0;
    for (const {x,z,dx,dz} of sites) {
      const d2 = (x-camera.position.x)**2 + (z-camera.position.z)**2 + (level-camera.position.y)**2;
      if (d2 > 10000) continue;
      const wave = swellHeight(x,z,t);
      const power = smooth(.18,.68,wave) * (1-smooth(3600,10000,d2));
      if (!power) continue;
      const air = surfaceWeatherAt(tornadoSite(map),t,x,z,level+1,map);
      for (let i=0; i<36; i++) {
        const seed = x*.137+z*.21+i*7.3;
        const age = t*1.25 + seed - Math.floor(t*1.25 + seed);
        const side = 3.2*Math.sin(seed), out = age*(.6+power);
        const lift = 4*age*(1-age);
        position.setXYZ(count, x+dx*out-dz*side+air.windX*age*.12,
          level+wave+lift*power*(1.45+.95*Math.cos(seed*3.)),
          z+dz*out+dx*side+air.windZ*age*.12);
        strength.setX(count++,light*power*lift*.62);
      }
      if (count >= capacity) break;
    }
    if (!count) return;
    position.needsUpdate = strength.needsUpdate = true;
    ref.current.geometry.setDrawRange(0,count);
    ref.current.visible = true;
  });
  return sites.length ? <points ref={ref} geometry={geometry} frustumCulled={false} raycast={() => {}}>
    <shaderMaterial transparent depthWrite={false} vertexShader={vertexShader} fragmentShader={fragmentShader}/>
  </points> : null;
}
