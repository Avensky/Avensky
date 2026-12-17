import { CircleGeometry, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { turbineSurface } from "./turbineSurface.ts";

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
  const contacts = Array.from({ length: 6 }, () => new Vector3());
  const next = new Vector3();
  const uniforms = {
    deckRadius: { value: radius }, pitch: { value: pitch }, pressure: { value: contacts },
    bladeAngle: { value: 0 }, charge: { value: 0 }, brilliance: { value: 1 },
  };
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
  material.customProgramCacheKey = () => "garage-turbine-v1";
  const mesh = new Mesh(new CircleGeometry(radius, 192), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = .005;
  mesh.name = "heroes-circular-garage-platform";
  mesh.receiveShadow = true;
  let cursor = 0;
  function press(x: number, z: number) {
    if (x*x + z*z > (.837 * radius) ** 2) return;
    pressureCell(x, z, next);
    for (const c of contacts) {
      if (c.z > 0 && c.x === next.x && c.y === next.y) { c.z = 1; return; }
    }
    contacts[cursor].copy(next);
    cursor = (cursor + 1) % contacts.length;
  }
  // Call after sampling the feet. A held step doesn't keep the demand
  // renderer alive, a released one gets a brief afterglow.
  function advance(dt: number, engaged: boolean, reduced: boolean) {
    const delta = Math.min(.1, Math.max(0, dt));
    let fading = false;
    for (const c of contacts) {
      if (c.z <= 0) continue;
      if (c.z < 1) fading = true;
      c.z = Math.max(0, c.z - delta / .58);
    }
    const power = uniforms.charge;
    if (reduced) power.value = engaged ? .58 : 0;
    else {
      power.value = Math.max(0, Math.min(1, power.value + delta * (engaged ? .31 : -.84)));
      // Moderate blade frequency with a wider, faster-moving energy front.
      uniforms.bladeAngle.value = (uniforms.bladeAngle.value + delta * 1.46 * power.value ** 2) % wrap;
    }
    return fading || (!reduced && (engaged || power.value > 0));
  }
  return {
    mesh, press, advance, uniforms,
    setBrightness(value: number) { uniforms.brilliance.value = value; },
    dispose() { material.dispose(); mesh.geometry.dispose(); },
  };
}
