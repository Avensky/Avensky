import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { BackSide, Color, Vector3, type Mesh, type ShaderMaterial, type SphereGeometry } from "three";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../store/session/networkStore";
import { cloudNoise } from "./cloudNoise";
import type { StormFlash } from "./stormFlash";
import { weatherSchedule } from "./weather";
import { weatherField } from "./weatherShader";
import { daylight } from "./worldSkyLighting";
import type { visibilityAt } from "./visibility";

const vertexShader = `
  varying vec3 direction;
  void main() {
    direction = position;
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
    gl_Position = clip.xyww;
  }`;
const fragmentShader = `
  uniform vec3 horizon, zenith, strike;
  uniform sampler2D clouds;
  ${weatherField}
  uniform float seconds, haze, horizonBand, clearing, night;
  uniform vec3 nightHorizon;
  varying vec3 direction;
  // The frame travels with the weather. Integer texture repeats make every
  // layer continuous when the presentation clock wraps at the end of a cycle.
  vec2 drift(vec2 point) {
    return vec2(dot(point, frontAxis) - seconds * frontSpeed,
                dot(point, vec2(-frontAxis.y, frontAxis.x))) / (cycleLength * frontSpeed);
  }
  float billows(vec2 p) { return texture2D(clouds, p).r; }
  // Project a low cloud base below the normal deck. The eye and its edge
  // follow the same world-space track as the rain, even from a moving car.
  vec3 eyewall(vec3 sky, vec3 ray, float e, float light, vec3 track) {
    vec2 offset = cameraPosition.xz - track.xy;
    float height = max(30., 67. - cameraPosition.y);
    vec2 point = offset + ray.xz * (height * inversesqrt(e * e + .0036));
    float radius = length(point);
    // Rotate the noise in Cartesian space to keep the spiral free of a seam.
    // Outer bands trail the faster inner wall. Reuse the same cloud tile.
    vec2 billowPoint = offset + ray.xz * (height * inversesqrt(e * e + .024));
    float angle = min(length(billowPoint), 720.) * .0044 - seconds * .076;
    float c = cos(angle), s = sin(angle);
    vec2 uv = mat2(c, s, -s, c) * billowPoint * .0034;
    float roll = billows(uv);
    float tufts = billows(uv * 3.7 + .21 * roll);
    float depth = .59 * roll + .41 * tufts;
    vec2 band = cycloneBands(radius + 205. * (depth - .48));
    float inside = 1. - cycloneBands(length(offset)).x;
    // From inside, even the low rays which pass under the cloud base hit
    // the far curtain. From outside, the near wall obscures the blue opening.
    float veil = inside * (1. - smoothstep(.07, .22, e));
    float gap = inside * (1. - band.x);
    float lip = 4. * gap * (1. - gap);
    float relief = clamp(3. * (roll - billows(uv + vec2(.035, .01))), -.3, .5);
    vec3 wall = mix(vec3(.014, .027, .049), vec3(.19, .245, .30),
      smoothstep(.28, .70, depth + .24 * relief));
    wall += vec3(.94, .84, .68) * lip * (.24 + .48 * light) * (.68 + relief);
    vec3 opening = mix(vec3(.53, .75, .89), vec3(.043, .23, .56), smoothstep(.12, .78, e));
    opening += vec3(1., .81, .49) * (.11 * light + .69 * pow(light, 32.));
    opening += vec3(.22, .21, .2) * smoothstep(.54, .8, tufts) * .38;
    return mix(sky, mix(wall, opening, gap), track.z * max(veil, band.y));
  }
  void main() {
    vec3 ray = normalize(direction);
    float e = max(0., ray.y);
    // Flatten the projection near the horizon so the distant bank stays stable
    // when the driver climbs the viaduct or looks out from the hills.
    float height = max(75., 265. - cameraPosition.y);
    vec2 deck = cameraPosition.xz + ray.xz * (height * inversesqrt(e * e + .0225));
    vec3 front = conditionsAt(deck, seconds);
    vec2 p = drift(deck);
    float wisps = billows(3. * p + vec2(.31, .42));
    vec2 low = p * 6. + .13 * wisps;
    float bank = billows(low);
    float detail = billows(p * 19. + .2 * bank);
    float depth = bank * .65 + detail * .23 + wisps * .12;
    float density = depth + front.y * .39 - .56;
    float cover = smoothstep(-.035, .115, density);
    vec3 sky = mix(horizon, zenith, smoothstep(0., .62, e));
    vec3 sun = normalize(vec3(-120., 180., -80.));
    float light = max(0., dot(ray, sun));
    float gapLight = (1. - front.y) * light * light;
    vec3 breakthrough = vec3(1., .56, .19) * clearing * gapLight;
    sky += breakthrough * (.35 + .7 * wisps);
    sky += vec3(.52, .34, .14) * gapLight * (.14 + .86 * pow(light, 24.));
    sky = mix(sky, vec3(.84, .87, .93), smoothstep(.48, .78, wisps) * .42 * (1. - front.y));

    // The sunward edge is thinner and catches light ahead of the dark base.
    float edge = clamp((bank - billows(low + vec2(.034, -.007))) * 3., 0., 1.);
    float thickness = smoothstep(.0, .42, density);
    vec3 base = mix(vec3(.63, .70, .76), vec3(.018, .030, .050), front.y);
    vec3 cloud = base * (1.16 - .54 * thickness);
    cloud += vec3(.34, .39, .44) * ((1. - thickness) * .38 + edge * .32);
    cloud += vec3(1., .86, .67) * (edge + .48 * (1. - thickness)) * gapLight;
    cloud += breakthrough * (1. - thickness) * (.57 + edge);
    cloud += vec3(.13, .16, .19) * edge * front.y;
    sky = mix(sky, cloud, cover);

    // Rain hangs below the shelf. Sample a distant column independently of
    // the camera's local precipitation so the storm can arrive from offshore.
    vec2 column = cameraPosition.xz + ray.xz * 1150. - frontAxis * e * 150.;
    vec2 q = drift(column);
    float rain = conditionsAt(column, seconds).x;
    float shafts = billows(6. * q) * .72 + billows(45. * q) * .28;
    float curtain = smoothstep(.29, .65, shafts) * rain * smoothstep(.04, .48, front.x) *
      (1. - smoothstep(.08, .19 + .12 * shafts, e));
    sky = mix(sky, vec3(.049, .075, .105), curtain * .72);

    vec3 track = cycloneTrack(seconds);
    if (track.z > 0.) sky = eyewall(sky, ray, e, light, track);

    if (strike.z > 0.) {
      vec3 toward = normalize(vec3(strike.x, 245., strike.y) - cameraPosition);
      float glow = smoothstep(.78, 1., dot(toward, ray));
      sky += vec3(.48, .62, .86) * strike.z * glow * glow * (.25 + .75 * detail);
    }
    // Narrow the haze band above the coast so the rain shafts remain
    // visible close to the horizon without exposing the water tile boundary.
    float visibility = smoothstep(.0, horizonBand, e) * (1. - haze * haze * .87);
    vec3 day = mix(horizon, sky, visibility);
    // Let the horizon retain a warm edge during the transition.
    day += vec3(.27, .062, .009) * night * (1. - night) * (1. - smoothstep(.04, .36, e));
    gl_FragColor = vec4(mix(day, nightHorizon, night), 1.);
    #include <colorspace_fragment>
  }`;

/** Far-depth sky runs only behind opaque scenery. Night retains the authored star field. */
export function WeatherSky({ flash, night, visibility }: {
  flash: RefObject<StormFlash>; night: RefObject<number>; visibility: RefObject<ReturnType<typeof visibilityAt> | null>;
}) {
  const mesh = useRef<Mesh<SphereGeometry, ShaderMaterial>>(null);
  const uniforms = useMemo(() => ({
    horizon: { value: new Color() }, zenith: { value: new Color() },
    night: { value: 0 }, nightHorizon: { value: new Color() },
    seconds: { value: 0 }, haze: { value: 0 }, horizonBand: { value: .065 }, clearing: { value: 0 },
    clouds: { value: cloudNoise() }, strike: { value: new Vector3() },
  }), []);
  useEffect(() => () => uniforms.clouds.value.dispose(), [uniforms]);
  useFrame(({ scene }) => {
    if (!mesh.current || !visibility.current) return;
    mesh.current.visible = night.current < 1;
    if (!mesh.current.visible) return;
    const time = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const { cloud, fog } = visibility.current;
    const u = mesh.current.material.uniforms;
    daylight(u.horizon.value, cloud, u.zenith.value);
    u.night.value = night.current;
    if (scene.background instanceof Color) u.nightHorizon.value.copy(scene.background);
    u.seconds.value = time % weatherSchedule;
    u.haze.value = visibility.current.haze;
    u.horizonBand.value = visibility.current.horizonBand;
    // Warm rim light peaks as the fog breaks. Rain and storm have enough
    // cloud cover to keep it suppressed while the front is overhead.
    u.clearing.value = 4 * fog * (1 - fog) * Math.max(0, 1 - cloud * 1.6);
    u.strike.value.set(flash.current.x, flash.current.z, flash.current.level);
  });
  return <mesh ref={mesh} name="daylight-sky" frustumCulled={false} renderOrder={900} raycast={() => {}}>
    <sphereGeometry args={[1, 24, 16]} />
    <shaderMaterial side={BackSide} depthWrite={false} toneMapped={false}
      uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader} />
  </mesh>;
}
