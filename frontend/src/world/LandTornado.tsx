import { useContext, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Object3D, type InstancedMesh, MathUtils, type Mesh, type PlaneGeometry, type ShaderMaterial } from "three";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { useNetworkStore } from "../store/session/networkStore";
import { useWorldStore } from "../store/world/worldStore";
import { cloudNoise } from "./cloudNoise";
import { StormFlashContext } from "./stormFlash";
import { tornadoAt, tornadoSite, type TornadoSite } from "./tornadoTrack";

// One depth-tested sheet. Narrow the lower rows to avoid shading empty
// screen space on either side of the funnel when driving past it.
const vertexShader = `
  varying vec2 metres;
  varying float across;
  void main() {
    float h = uv.y * 104.;
    float width = 29. + 86. * smoothstep(20., 50., h);
    across = uv.x * 2. - 1.;
    metres = vec2(across * width, h);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(metres.x, position.y, 0., 1.);
  }`;

const fragmentShader = `
  uniform sampler2D clouds;
  uniform float age, strength, opacity, contact, damp, daylight, flash;
  varying vec2 metres;
  varying float across;
  float noiseAt(vec2 p) { return texture2D(clouds, p).r - .5; }
  void main() {
    float y = metres.y;
    float h = min(1., y / 54.);
    float lean = h * (6. * sin(age * .29 + 5.2 * h) - 10.);
    float x = metres.x - lean;
    // A broad, darker lowering stays connected to the developing funnel
    // before dust or spray can lift from the road shoulder.
    vec2 q = metres * vec2(.008, .023) + vec2(age * .021, -age * .006);
    float mass = noiseAt(q);
    float edge = noiseAt(q * 3.8 + mass * .22 - age * .012);
    float billow = noiseAt(q * vec2(1.7, 1.2) + edge * .21 + .4);
    float base = 63. + 13. * billow + .0014 * x * x - .054 * x;
    float bank = length(vec2(x * .0098, (y - base) * .035));
    float shelf = 1. - smoothstep(.56, 1.09, bank - mass * .82 - edge * .57);
    shelf *= smoothstep(26., 40., y) * (1. - smoothstep(83., 103., y));

    // Shear the texture across the narrowing column. Broad folds spin
    // slowly while finer strands corkscrew up the surface.
    float radius = 2.6 + 5. * h + 23. * h * h * h;
    float s = x / radius;
    vec2 uv = vec2(.21 * s - .85 * h + age * .12, .045 * y - .11 * s - age * .064);
    float roll = noiseAt(uv);
    float wisps = noiseAt(uv * vec2(2.9, 4.6) + roll * .39 + age * .045);
    float grain = noiseAt(uv * vec2(7.8, 11.) - age * .061);
    float d = abs(s + .48 * roll);
    float folds = .53 * roll + .32 * wisps + .15 * grain;
    float core = 1. - smoothstep(.43, 1.28, d - 1.85 * folds);
    float tip = (1. - strength) * 38. + (1. - contact) * 5.;
    core *= smoothstep(tip - 3., tip + 3., y + roll * 5.) * (1. - smoothstep(42., 65., y));
    float rim = smoothstep(-.52, 1., s) * .5 + .32 * min(1., d);
    float shade = clamp(.06 + rim * .69 + 1.44 * folds, 0., 1.);
    vec3 column = mix(vec3(.012, .018, .024), vec3(.22, .25, .28), shade);
    float relief = clamp(.09 + mass * 1.05 + edge * .76 + billow * .46
      + .58 * smoothstep(46., 84., y), 0., 1.);
    vec3 cloud = mix(vec3(.018, .025, .037), vec3(.36, .42, .47), relief);
    vec3 color = mix(cloud, column, core);

    // Ground material rises outwards and then wraps around the stem.
    // The road's rain history shifts the spray from ochre grit to cool mist.
    vec2 flow = vec2(x * .036 + age * .092, .069 * y - .014 * abs(x) - age * .088);
    float dirt = noiseAt(flow);
    float flecks = noiseAt(flow * 4.6 + .18 * dirt - age * .039);
    float skirt = length(vec2(x / 19., (y - 1.7) / 8.8));
    float debris = 1. - smoothstep(.16, 1.16, skirt - 1.1 * dirt - .47 * flecks);
    debris *= contact * smoothstep(0., .38, y) * (1. - smoothstep(11., 17., y));
    vec3 plume = mix(vec3(.57, .30, .105), vec3(.34, .48, .56), damp);
    color = mix(color, plume * (.74 + dirt + .65 * flecks), debris * .86);
    color = color * daylight + vec3(.38, .45, .54) * flash;
    float alpha = max(max(core, shelf), debris) * strength * opacity;
    alpha *= 1. - smoothstep(.82, 1., abs(across));
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }`;

export function LandTornado() {
  const map = useWorldStore(s => s.map);
  const site = tornadoSite(map);
  return site ? <Column site={site} day={map?.sky === "foggy_day"} /> : null;
}

function Column({ site, day }: { site: TornadoSite; day: boolean }) {
  const mesh = useRef<Mesh<PlaneGeometry, ShaderMaterial>>(null);
  const fragments = useRef<InstancedMesh>(null);
  const shard = useMemo(() => new Object3D(), []);
  const flash = useContext(StormFlashContext);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  const uniforms = useMemo(() => ({
    age: { value: 0 }, strength: { value: 0 }, contact: { value: 0 }, damp: { value: 0 },
    opacity: { value: 0 }, flash: { value: 0 }, daylight: { value: 1 }, clouds: { value: cloudNoise() },
  }), []);
  useEffect(() => () => uniforms.clouds.value.dispose(), [uniforms]);
  useFrame(({ camera }) => {
    const plane = mesh.current;
    if (!plane) return;
    plane.visible = false;
    const debris = fragments.current;
    if (debris) debris.visible = false;
    const event = tornadoAt(site, vehiclePresentationSeconds(useNetworkStore.getState().snapshot));
    if (!event) return;
    const dx = camera.position.x - event.x, dz = camera.position.z - event.z;
    const distance = Math.hypot(dx, dz);
    const still = reduced?.matches || usePreferencesStore.getState().reducedMotion;
    if (debris && !still && event.contact > 0 && distance < 180) {
      debris.visible = true;
      debris.position.set(event.x, event.y, event.z);
      for (let i=0; i<debris.count; i++) {
        const u = (event.age * (.22 + (i%5)*.025) + i*.618034) % 1;
        const turn = i*2.4 + u*12;
        const arc = Math.sin(Math.PI*u) * event.contact;
        const radius = 1.6 + u * 7;
        shard.position.set(Math.cos(turn)*radius, .18 + arc*(3+i%11), Math.sin(turn)*radius);
        shard.rotation.set(turn*2, turn, i+u*19);
        shard.scale.set(.2+.09*(i%4), .055, .13+.04*(i%3)).multiplyScalar(arc);
        shard.updateMatrix();
        debris.setMatrixAt(i,shard.matrix);
      }
      debris.instanceMatrix.needsUpdate = true;
    }
    if (distance <= 6 || distance >= 790) return;
    plane.visible = true;
    plane.position.set(event.x, event.y + 52, event.z);
    plane.rotation.y = Math.atan2(dx, dz);
    const u = plane.material.uniforms;
    u.age.value = still ? 0 : event.age;
    u.strength.value = event.strength;
    u.contact.value = event.contact;
    u.damp.value = MathUtils.smoothstep(event.wetness, .06, .55);
    u.opacity.value = MathUtils.smoothstep(distance, 6, 32)
      * (1 - MathUtils.smoothstep(distance, 250, 790)) * .95;
    u.flash.value = still ? 0 : flash?.current.level ?? 0;
    u.daylight.value = day ? 1 : .09;
  });
  return <>
    <instancedMesh ref={fragments} args={[undefined, undefined, 36]} visible={false}
      frustumCulled={false} raycast={() => {}} name="tornado-fragments">
      <boxGeometry />
      <meshStandardMaterial color="#655545" roughness={.92} />
    </instancedMesh>
    <mesh ref={mesh} name="land-tornado" visible={false} raycast={() => {}}>
    <planeGeometry args={[230, 104, 1, 16]} />
    <shaderMaterial uniforms={uniforms} transparent depthWrite={false} toneMapped={false}
      vertexShader={vertexShader} fragmentShader={fragmentShader} />
    </mesh>
  </>;
}
