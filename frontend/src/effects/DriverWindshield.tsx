import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { DataTexture, DoubleSide, Float32BufferAttribute, LinearFilter, Matrix4, PlaneGeometry, RedFormat, ShaderMaterial, Vector2, Vector3, Vector4, type BufferGeometry, type Mesh } from "three";
import { useFleetPoseReader, vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../store/session/networkStore";
import { useWorldStore } from "../store/world/worldStore";
import { useWiperMode } from "../ui/Cockpit/wiperMode";
import { rainCover } from "../world/rainCover";
import { weatherAt } from "../world/weather";
import { Windshield, sweepBins } from "./windshield";
import { clearDriverWiperSweep, getWindshieldSurface, setDriverWiperSweep } from "./windshieldSurface";

const vertex = `
  attribute vec2 wipeLeft, wipeRight;
  varying vec2 glass;
  varying vec2 physicalLeft, physicalRight;
  void main() {
    glass = vec2(uv.x * 2., uv.y);
    physicalLeft = wipeLeft;
    physicalRight = wipeRight;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;

const fragment = `
  uniform float water, angle, drawBlades, physicalWipers;
  uniform vec4 leftBlade, rightBlade;
  uniform vec2 wipeAngles;
  uniform sampler2D swept;
  varying vec2 glass;
  varying vec2 physicalLeft, physicalRight;

  // Find the rotation at which the actual rubber segment crosses this point
  // in its pivot plane. Each blade keeps its own pivot, length and sweep angle.
  void physicalWiper(vec2 point, vec4 ends, float radians, inout float wet) {
    vec2 direction = ends.zw - ends.xy;
    float a = dot(direction, direction), b = dot(ends.xy, direction);
    float discriminant = b * b - a * (dot(ends.xy, ends.xy) - dot(point, point));
    if (a < .00000001 || discriminant < 0.) return;
    float at = (-b + sqrt(discriminant)) / a;
    if (at < -.00001 || at > 1.00001) at = (-b - sqrt(discriminant)) / a;
    if (at < -.00001 || at > 1.00001) return;
    vec2 rest = ends.xy + at * direction;
    float rotation = atan(point.y, point.x) - atan(rest.y, rest.x);
    float pass = atan(sin(rotation), cos(rotation)) / radians;
    if (pass >= -.00001 && pass <= 1.00001)
      wet = min(wet, texture2D(swept, vec2(clamp(pass, 0., 1.), .5)).r);
  }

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
    if (physicalWipers > .5) {
      physicalWiper(physicalLeft, leftBlade, wipeAngles.x, wet);
      physicalWiper(physicalRight, rightBlade, wipeAngles.y, wet);
    } else {
      wiper(glass - vec2(.27, -.04), wet, blade);
      wiper(glass - vec2(1.06, -.04), wet, blade);
    }
    float drop = beads(glass * 44., wet);
    float ink = blade * drawBlades;
    float opacity = max(drop * .65, ink);
    if (opacity < .01) discard;
    gl_FragColor = vec4(mix(vec3(.72, .84, .94), vec3(.012, .018, .024), ink), opacity);
    #include <colorspace_fragment>
  }`;

export function DriverWindshield({ player, visible = true }: { player: string; visible?: boolean }) {
  const glass = useRef<Mesh<BufferGeometry, ShaderMaterial>>(null);
  const drewOnCanvas = useRef(false);
  const read = useFleetPoseReader();
  const map = useWorldStore(s => s.map);
  const covered = useMemo(() => rainCover(map), [map]);
  const state = useRef(new Windshield());
  const lateral = useRef(new Vector3());
  const offset = useRef(new Vector3());
  const parentInverse = useRef(new Matrix4());
  const fallback = useMemo(() => {
    const geometry = new PlaneGeometry(1.56, .72);
    for (const name of ["wipeLeft", "wipeRight"])
      geometry.setAttribute(name, new Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2));
    return geometry;
  }, []);
  const uniforms = useMemo(() => {
    const texture = new DataTexture(new Uint8Array(sweepBins), sweepBins, 1, RedFormat);
    texture.minFilter = texture.magFilter = LinearFilter;
    return { swept: { value: texture }, water: { value: 0 }, angle: { value: 0 }, drawBlades: { value: 1 },
      physicalWipers: { value: 0 }, leftBlade: { value: new Vector4() }, rightBlade: { value: new Vector4() },
      wipeAngles: { value: new Vector2(-1, -1) } };
  }, []);
  const material = useMemo(() => new ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: vertex, fragmentShader: fragment, uniforms,
  }), [uniforms]);
  useEffect(() => () => {
    uniforms.swept.value.dispose();
    material.dispose();
    fallback.dispose();
  }, [fallback, material, uniforms]);
  useEffect(() => () => clearDriverWiperSweep(player), [player]);

  // One owner advances the cycle before the physical vehicle rig consumes it.
  useFrame(() => {
    const pose = read(player);
    // A briefly missing interpolation frame holds the last blade position.
    // Only an actual owner/session teardown clears the published sweep.
    if (!pose) return;
    const time = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    if (pose.health?.defeated) {
      state.current.step(time, 0, 0, false, false);
      setDriverWiperSweep(player, state.current.sweep);
      return;
    }
    const binding = getWindshieldSurface(player);
    const probe = offset.current;
    if (binding?.geometry.boundingSphere) {
      binding.source.updateWorldMatrix(true, false);
      probe.copy(binding.geometry.boundingSphere.center).applyMatrix4(binding.source.matrixWorld);
    } else {
      // Auto follows the car even while the chase camera is outside shelter.
      probe.fromArray(pose.position);
      probe.y += 1;
    }
    const { x, y, z } = probe;
    const rain = covered(x, y, z) ? 0 : weatherAt(time, x, z).rain;
    const mask = pose.cockpit_mask ?? 0;
    const preferences = useWiperMode.getState();
    const manual = preferences.automatic ? null : (mask >>> 2) & 3;
    const sensor = state.current;
    sensor.step(time, rain, manual, Boolean(mask & 4096), Boolean((pose.cabin_mask ?? 0) & 32768), preferences.intervalSeconds);
    setDriverWiperSweep(player, sensor.sweep);
  }, -1);

  useFrame(({ camera }) => {
    const surface = glass.current;
    if (!surface) return;
    const pose = read(player);
    surface.visible = false;
    if (!visible || !pose || pose.health?.defeated) return;
    const binding = getWindshieldSurface(player);
    const sensor = state.current;
    const u = surface.material.uniforms;
    u.water.value = sensor.water;
    // Dry glass emits no fragments when the car supplies its own blades.
    // Keep the first canvas draw so the first rain or washer pass is already warm.
    if (drewOnCanvas.current && binding?.hasPhysicalWipers && sensor.water === 0) return;
    surface.visible = true;
    surface.geometry = binding?.geometry ?? fallback;
    if (binding) {
      // Use every authored glass triangle, including the curved outer edges.
      // The surface stays on the car when the driver's camera moves or turns.
      binding.source.updateWorldMatrix(true, false);
      surface.matrix.copy(binding.source.matrixWorld);
      if (surface.parent) surface.matrix.premultiply(parentInverse.current.copy(surface.parent.matrixWorld).invert());
    } else {
      // Other vehicle models retain the existing chassis-relative fallback.
      surface.quaternion.fromArray(pose.rotation);
      const side = lateral.current.set(1, 0, 0).applyQuaternion(surface.quaternion);
      const eyeX = offset.current.fromArray(pose.position).sub(camera.position).dot(side);
      const center = offset.current.set(eyeX, -.065, .68).applyQuaternion(surface.quaternion);
      surface.position.copy(camera.position).add(center);
      surface.rotateY(Math.PI);
      surface.rotateX(.69);
      surface.updateMatrix();
    }
    surface.matrixWorldNeedsUpdate = true;
    u.angle.value = .07 + 1.77 * sensor.sweep;
    // Real blades stay visible at park. The generic blades must too: fading
    // them by sweep angle caused the apparent on/off flicker every cycle.
    u.drawBlades.value = binding?.hasPhysicalWipers ? 0 : 1;
    u.physicalWipers.value = binding?.wipers ? 1 : 0;
    if (binding?.wipers) {
      u.leftBlade.value.copy(binding.wipers[0].blade);
      u.rightBlade.value.copy(binding.wipers[1].blade);
      u.wipeAngles.value.set(binding.wipers[0].radians, binding.wipers[1].radians);
    }
    const strip: DataTexture = u.swept.value;
    strip.image.data?.set(sensor.levels);
    strip.needsUpdate = true;
  });
  return <mesh ref={glass} name="driver-windshield" renderOrder={400} raycast={() => {}}
    onAfterRender={renderer => { if (renderer.getRenderTarget() === null) drewOnCanvas.current = true; }}
    geometry={fallback} material={material} matrixAutoUpdate={false} frustumCulled={false} dispose={null} />;
}
