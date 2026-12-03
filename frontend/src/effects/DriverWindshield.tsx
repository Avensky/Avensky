import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { DataTexture, LinearFilter, RedFormat, Vector3, type Mesh, type PlaneGeometry, type ShaderMaterial } from "three";
import { useFleetPoseReader, vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../store/session/networkStore";
import { useWorldStore } from "../store/world/worldStore";
import { useWiperMode } from "../ui/Cockpit/wiperMode";
import { rainCover } from "../world/rainCover";
import { weatherAt } from "../world/weather";
import { Windshield, sweepBins } from "./windshield";

const vertex = `
  varying vec2 glass;
  void main() {
    glass = vec2(uv.x * 2., uv.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;

const fragment = `
  uniform float water, angle, motion;
  uniform sampler2D swept;
  varying vec2 glass;

  // Both pivots read the same 128-byte history. Only the rubber span clears
  // glass, leaving water around the pivots and above the tip of each arc.
  void wiper(vec2 local, inout float wet, inout float blade) {
    float r = length(local);
    if (r > 1.) return;
    float arc = (atan(local.y, local.x) - .07) / 1.77;
    if (arc >= 0. && arc <= 1. && r > .19 && r < .98) {
      wet = min(wet, texture2D(swept, vec2(arc, .5)).r);
    }
    float reach = dot(local, vec2(cos(angle), sin(angle)));
    if (reach < 0. || reach > .98) return;
    float width = reach > .19 ? .012 : .007;
    float d = abs(dot(local, vec2(-sin(angle), cos(angle))));
    blade = max(blade, 1. - smoothstep(width - .003, width + .003, d));
  }

  // A fixed irregular bead pattern adheres to the glass as the camera turns.
  // More water grows existing beads and fills in smaller ones between them.
  float beads(vec2 p, float wet) {
    vec2 id = floor(p);
    vec3 h = fract(id.xyx * vec3(.1031, .1030, .0973));
    h += dot(h, h.yzx + 33.33);
    vec3 seed = fract((h.xxy + h.yzz) * h.zyx);
    vec2 q = fract(p) - .5 - (seed.xy - .5) * .57;
    q.y *= .84;
    float size = (.075 + .12 * seed.x) * smoothstep(seed.z * .76, seed.z * .76 + .24, wet);
    float drop = 1. - smoothstep(.63, 1., length(q) / max(.001, size));
    return drop * smoothstep(.012, .075, size) * (.30 + .65 * smoothstep(-.05, .06, q.y));
  }

  void main() {
    float wet = water, blade = 0.;
    wiper(glass - vec2(.27, -.04), wet, blade);
    wiper(glass - vec2(1.06, -.04), wet, blade);
    float drop = beads(glass * 44., wet);
    float ink = blade * motion;
    float opacity = max(drop * .65, ink);
    if (opacity < .01) discard;
    gl_FragColor = vec4(mix(vec3(.72, .84, .94), vec3(.012, .018, .024), ink), opacity);
    #include <colorspace_fragment>
  }`;

export function DriverWindshield({ player }: { player: string }) {
  const glass = useRef<Mesh<PlaneGeometry, ShaderMaterial>>(null);
  const read = useFleetPoseReader();
  const map = useWorldStore(s => s.map);
  const covered = useMemo(() => rainCover(map), [map]);
  const state = useRef(new Windshield());
  const lateral = useRef(new Vector3());
  const offset = useRef(new Vector3());
  const uniforms = useMemo(() => {
    const texture = new DataTexture(new Uint8Array(sweepBins), sweepBins, 1, RedFormat);
    texture.minFilter = texture.magFilter = LinearFilter;
    return { swept: { value: texture }, water: { value: 0 }, angle: { value: 0 }, motion: { value: 0 } };
  }, []);
  useEffect(() => () => uniforms.swept.value.dispose(), [uniforms]);

  useFrame(({ camera }) => {
    const surface = glass.current;
    if (!surface) return;
    const pose = read(player);
    surface.visible = false;
    if (!pose || pose.health?.defeated) return;
    const time = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const { x, y, z } = camera.position;
    const rain = covered(x, y, z) ? 0 : weatherAt(time, x, z).rain;
    const mask = pose.cockpit_mask ?? 0;
    const manual = useWiperMode.getState().automatic ? null : (mask >>> 2) & 3;
    const sensor = state.current;
    sensor.step(time, rain, manual, Boolean(mask & 4096), Boolean((pose.cabin_mask ?? 0) & 32768));
    if (!sensor.water && !sensor.sweep) return;

    // Place the overlay relative to the displayed chassis. Looking out of the
    // side window leaves the windshield behind. Nearer cabin geometry occludes it.
    surface.visible = true;
    surface.quaternion.fromArray(pose.rotation);
    const side = lateral.current.set(1, 0, 0).applyQuaternion(surface.quaternion);
    const eyeX = offset.current.fromArray(pose.position).sub(camera.position).dot(side);
    const center = offset.current.set(eyeX, -.065, .68).applyQuaternion(surface.quaternion);
    surface.position.copy(camera.position).add(center);
    surface.rotateY(Math.PI);
    surface.rotateX(.69);
    const u = surface.material.uniforms;
    u.water.value = sensor.water;
    u.angle.value = .07 + 1.77 * sensor.sweep;
    u.motion.value = Math.min(1, sensor.sweep * 35);
    const strip: DataTexture = u.swept.value;
    strip.image.data?.set(sensor.levels);
    strip.needsUpdate = true;
  });
  return <mesh ref={glass} name="driver-windshield" renderOrder={400} raycast={() => {}}>
    <planeGeometry args={[1.56, .72]} />
    <shaderMaterial transparent depthWrite={false} toneMapped={false}
      vertexShader={vertex} fragmentShader={fragment} uniforms={uniforms} />
  </mesh>;
}
