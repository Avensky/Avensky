import { CircleGeometry, Color, Group, MathUtils, Mesh, MeshStandardMaterial, PointLight, SRGBColorSpace, Vector3 } from "three";
import { GARAGE_LIGHT_COLORS } from "../../theme/garageLighting.ts";
import { DEFAULT_GARAGE_THEME } from "../../theme/garageEntry.ts";
import type { UITheme } from "../../theme/catalog.ts";
import { finCount, finsPerWave, pressureCapacity, turbineSurface } from "./turbineSurface.ts";

// Two companion colors surround the garage fixture color. Light and neutral
// themes get a deliberate tint instead of a barely visible hue rotation.
const rimColors: Record<UITheme, readonly [number, number]> = {
  "pit-wall": [0xf02c1a, 0xffed8c],
  navy: [0x5926ed, 0x39e7ff],
  "hacker-blue": [0x184aff, 0x35ffd4],
  forest: [0x00a982, 0xd8ef62],
  hacker: [0x00d6aa, 0xe2ff29],
  black: [0xe36816, 0xfff2a5],
  "black-carbon": [0x476ea9, 0x9affff],
  "black-red": [0xbd0754, 0xff9832],
  "black-ice": [0x2655fe, 0xa0ffec],
  "deep-purple": [0x5521fa, 0xff56c8],
  "pastel-purple": [0x9162fd, 0xff98c0],
  scarlet: [0xc70839, 0xff8313],
  strawberry: [0xb81de8, 0xff945b],
  white: [0x6c99ee, 0xffdaaa],
};

// The staggered rows and cell pitch are shared with the fragment shader.
// A contact is in deck-local metres. The nearest centre owns the whole seam.
const pitch = .48;
const row = pitch * Math.sqrt(3);
export function pressureCell(x: number, z: number, out: Vector3) {
  const ax = Math.round(x / pitch) * pitch, az = Math.round(z / row) * row;
  const bx = (Math.floor(x / pitch) + .5) * pitch, bz = (Math.floor(z / row) + .5) * row;
  const first = (x - ax) ** 2 + (z - az) ** 2 <= (x - bx) ** 2 + (z - bz) ** 2;
  out.set(first ? ax : bx, first ? az : bz, 1);
}

const wrap = Math.PI * 2;
export function createGarageTurbine(radius: number) {
  const contacts = Array.from({ length: pressureCapacity }, () => new Vector3());
  const next = new Vector3();
  const uniforms = {
    deckRadius: { value: radius }, pitch: { value: pitch }, pressure: { value: contacts },
    flow: { value: 0 }, launch: { value: 0 },
    breath: { value: 0 }, flash: { value: 0 },
    spectrumLow: { value: new Color() }, spectrumHigh: { value: new Color() },
    markerColor: { value: new Color() },
    rimLow: { value: new Color() }, rimBase: { value: new Color() }, rimHigh: { value: new Color() },
    bladeAngle: { value: 0 }, finTravel: { value: 0 }, charge: { value: 0 }, brilliance: { value: 1 },
  };
  // Bounce the two sides of the glass into the room. These never cast
  // shadows, move with the blades or change the renderer's light count.
  const lights = new Group();
  lights.name = "garage-turbine-spill";
  const warm = new PointLight(0xffffff, 0, 12, 1.65);
  const cool = new PointLight(0xffffff, 0, 12, 1.65);
  warm.position.set(radius * .83, .84, -radius * .35);
  cool.position.set(-radius * .83, .84, radius * .35);
  lights.add(warm, cool);
  const seed = { h: 0, s: 0, l: 0 };
  let hue = 0, breathing = 0, beat = 0, monochrome = false;
  function illuminate(still: boolean) {
    const { spectrumLow, spectrumHigh, rimLow, rimHigh, brilliance, charge, launch, breath, flash } = uniforms;
    const spin = charge.value, push = launch.value;
    breath.value = still ? 0 : .5 - .5 * Math.cos(breathing);
    // A brief glint on the turning glass only. The reflected room light
    // follows a much slower envelope, never this pulse.
    flash.value = still ? 0 : spin * MathUtils.smoothstep(Math.cos(beat), .45, .99);
    if (still) {
      spectrumLow.value.copy(rimLow.value);
      spectrumHigh.value.copy(rimHigh.value);
    } else {
      // Drift through the spectrum from the selected theme, then pull
      // the two ends of the gradient back toward it as the rotor charges.
      const phase = seed.h + hue;
      const anchor = .68 + .20 * spin;
      spectrumLow.value.setHSL(phase - .065, .98, .54, SRGBColorSpace).lerp(rimLow.value, anchor);
      spectrumHigh.value.setHSL(phase + .092, .98, .64, SRGBColorSpace).lerp(rimHigh.value, anchor);
    }
    const power = Math.min(brilliance.value, 1.35) * (monochrome ? 0 :
      (1.65 + .75 * breath.value + 9 * spin * spin + 15 * push));
    warm.color.copy(spectrumHigh.value);
    cool.color.copy(spectrumLow.value);
    warm.intensity = power;
    cool.intensity = power;
  }
  function setTheme(theme: UITheme = DEFAULT_GARAGE_THEME, contrast = false, appTheme: UITheme = theme) {
    // App accents stay visible on the index marks even in a pinned room.
    uniforms.markerColor.value.set(contrast ? 0xffffff : GARAGE_LIGHT_COLORS[appTheme]);
    const [low, high] = rimColors[theme];
    uniforms.rimLow.value.set(contrast ? 0xffffff : low);
    uniforms.rimBase.value.set(contrast ? "#ffffff" : GARAGE_LIGHT_COLORS[theme]);
    uniforms.rimHigh.value.set(contrast ? 0xffffff : high);
    monochrome = contrast;
    uniforms.rimBase.value.getHSL(seed, SRGBColorSpace);
    if (seed.s < .22) uniforms.rimLow.value.getHSL(seed, SRGBColorSpace);
    // Preserve the running hue, pulse and rotor position across live changes.
    illuminate(contrast);
  }
  setTheme();
  // One opaque, shadow-receiving draw. The optical layer moves, never the
  // contact plane, the car, its collider or the door's interaction anchors.
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: .38, metalness: .54, envMapIntensity: .85 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec2 deckPoint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n deckPoint = vec2(position.x, -position.y);');
    shader.fragmentShader = turbineSurface + shader.fragmentShader.replace(
      '#include <color_fragment>', '#include <color_fragment>\n deckFinish(diffuseColor.rgb, totalEmissiveRadiance);');
  };
  material.customProgramCacheKey = () => "garage-turbine-v5";
  const mesh = new Mesh(new CircleGeometry(radius, 192), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = .005;
  mesh.name = "heroes-circular-garage-platform";
  mesh.receiveShadow = true;
  let held = 0;
  function press(x: number, z: number) {
    if (x*x + z*z > (.837 * radius) ** 2) return;
    pressureCell(x, z, next);
    // A moving tire can cross several seams while the other axle stays put.
    // Reuse the dimmest released cell, never a foot or tire still on the deck.
    let slot = -1;
    for (let i = 0; i < contacts.length; i++) {
      const c = contacts[i];
      if (c.z > 0 && c.x === next.x && c.y === next.y) { slot = i; break; }
      if (!(held & (1 << i)) && (slot < 0 || c.z < contacts[slot].z)) slot = i;
    }
    if (slot >= 0) {
      contacts[slot].copy(next);
      held |= 1 << slot;
    }
  }
  // A held contact stays bright without keeping the demand renderer awake.
  function advance(dt: number, engaged: boolean, reduced: boolean, speed = 0) {
    const delta = Math.min(.1, Math.max(0, dt));
    let fading = false;
    for (let i = 0; i < contacts.length; i++) {
      const c = contacts[i];
      if (c.z <= 0 || held & (1 << i)) continue;
      c.z = Math.max(0, c.z - delta / .58);
      if (c.z > 0) fading = true;
    }
    held = 0;
    const { charge, bladeAngle, finTravel, launch, flow } = uniforms;
    if (reduced || monochrome) {
      charge.value = engaged ? .58 : 0;
      launch.value = 0;
      illuminate(true);
      return fading;
    }
    // The handle starts a low spool. Only wheel travel can light the hot band,
    // so waiting for a shutter or holding the brake never fakes a launch.
    charge.value = Math.max(0, Math.min(1, charge.value + delta * (engaged ? .32 : -.71)));
    const target = engaged ? Math.min(1, Math.max(0, (Math.abs(speed) - .04) / .85)) : 0;
    launch.value += Math.min(delta * 3.5, Math.max(-delta * 1.55, target - launch.value));
    const spool = charge.value ** 2;
    // Measure both motions in fins. Never advance the rotor by half a
    // blade per frame, which would make it look stationary or reversed.
    // The light can overtake the metal, even while parked at 10 Hz.
    const rotation = Math.min(.44, delta * (4 * spool + 9 * launch.value));
    bladeAngle.value = (bladeAngle.value + rotation * wrap / finCount) % wrap;
    const chase = Math.min(1, delta * (2 + 3 * spool + 5 * launch.value));
    finTravel.value = (finTravel.value + chase) % finsPerWave;
    flow.value = (flow.value + delta * (.28 + .62 * spool + 1.07 * launch.value)) % wrap;
    hue = (hue + delta * (1 / 22 + .035 * spool + .07 * launch.value)) % 1;
    breathing = (breathing + delta * wrap / 4.8) % wrap;
    beat = (beat + delta * wrap * (.54 + .56 * spool + .80 * launch.value)) % wrap;
    illuminate(false);
    return fading || engaged || charge.value > 0 || launch.value > 0;
  }
  return {
    mesh, lights, press, advance, uniforms, setTheme,
    setBrightness(value: number) { uniforms.brilliance.value = MathUtils.clamp(value, 0, 3); },
    dispose() { material.dispose(); mesh.geometry.dispose(); },
  };
}
