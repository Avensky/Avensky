import { CircleGeometry, Color, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { GARAGE_LIGHT_COLORS } from "../../theme/garageLighting.ts";
import { DEFAULT_GARAGE_THEME } from "../../theme/garageEntry.ts";
import type { UITheme } from "../../theme/catalog.ts";
import { pressureCapacity, turbineSurface } from "./turbineSurface.ts";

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
    rimLow: { value: new Color() }, rimBase: { value: new Color() }, rimHigh: { value: new Color() },
    bladeAngle: { value: 0 }, charge: { value: 0 }, brilliance: { value: 1 },
  };
  function setTheme(theme: UITheme = DEFAULT_GARAGE_THEME, contrast = false) {
    const [low, high] = rimColors[theme];
    uniforms.rimLow.value.set(contrast ? 0xffffff : low);
    uniforms.rimBase.value.set(contrast ? "#ffffff" : GARAGE_LIGHT_COLORS[theme]);
    uniforms.rimHigh.value.set(contrast ? 0xffffff : high);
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
  material.customProgramCacheKey = () => "garage-turbine-v2";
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
    const { charge, bladeAngle, launch, flow } = uniforms;
    if (reduced) {
      charge.value = engaged ? .58 : 0;
      launch.value = 0;
      return fading;
    }
    // The handle starts a low spool. Only wheel travel can light the hot band,
    // so waiting for a shutter or holding the brake never fakes a launch.
    charge.value = Math.max(0, Math.min(1, charge.value + delta * (engaged ? .31 : -.84)));
    const target = engaged ? Math.min(1, Math.max(0, (Math.abs(speed) - .04) / .85)) : 0;
    launch.value += Math.min(delta * 3.5, Math.max(-delta * 1.55, target - launch.value));
    bladeAngle.value = (bladeAngle.value + delta * (.56 * charge.value ** 2 + 1.28 * launch.value)) % wrap;
    // Let the color drift on existing idle frames without waking a sleeping garage.
    flow.value = (flow.value + delta * (.18 + .48 * charge.value + .85 * launch.value)) % wrap;
    return fading || engaged || charge.value > 0 || launch.value > 0;
  }
  return {
    mesh, press, advance, uniforms, setTheme,
    setBrightness(value: number) { uniforms.brilliance.value = value; },
    dispose() { material.dispose(); mesh.geometry.dispose(); },
  };
}
