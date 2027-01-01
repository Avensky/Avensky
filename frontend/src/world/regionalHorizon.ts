import {
  BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial,
  Vector3, type Scene,
} from "three";
import { createBridgeHorizon } from "./bridgeHorizon.ts";
import { coastHeight } from "./regionalRelief.ts";

// The drivable world is in metres, +X east and +Z south. Compress only the
// rendering distance of the two skyline bands into the existing 3.8 km view.
// The farther, paler range draws first. Neither band is collision terrain.
const bearings = 512;
const bands = [
  { from: 13000, to: 56000, step: 430, radius: 3550, relief: 2.1, tint: [.64, .72, .84] },
  { from: 3200, to: 13000, step: 200, radius: 3350, relief: 1.35, tint: [.43, .52, .64] },
];

function ridge(eye: Vector3, dx: number, dz: number, band: typeof bands[number]) {
  let slope = 0;
  for (let d = band.from; d <= band.to; d += band.step) {
    const x = eye.x + d * dx, z = eye.z + d * dz;
    // Stay inside the binational survey, whose sampler clamps at its
    // borders. Do not stretch the last row of land over the Pacific.
    if (x < -24400 || x > 63400 || z < -58900 || z > 100000) continue;
    const y = coastHeight(x, z);
    if (y > 0) slope = Math.max(slope, (y - eye.y) / d);
  }
  // A modest vertical exaggeration keeps distant peaks legible at road
  // height. A bearing with no land above the eye has no curtain at all.
  return Math.min(.18, slope * band.relief) * band.radius;
}

export function createRegionalHorizon() {
  const geometry = new BufferGeometry();
  const count = bands.length * bearings;
  const positions = new Float32Array(6 * count);
  const colors = new Float32Array(6 * count);
  const indices = new Uint16Array(6 * count);
  const dx = new Float32Array(bearings), dz = new Float32Array(bearings);
  for (let i = 0; i < bearings; i++) {
    const angle = 2 * Math.PI * i / bearings;
    dx[i] = Math.sin(angle);
    dz[i] = -Math.cos(angle);
    for (let b = 0; b < bands.length; b++) {
      const { radius, tint } = bands[b];
      const k = b * bearings + i;
      const a = 2 * k, c = 2 * (b * bearings + (i + 1) % bearings);
      positions.set([dx[i] * radius, 0, dz[i] * radius, dx[i] * radius, 0, dz[i] * radius], 6 * k);
      colors.set([1, 1, 1, ...tint], 6 * k);
      indices.set([a, c, a + 1, c, c + 1, a + 1], 6 * k);
    }
  }
  const position = new BufferAttribute(positions, 3);
  geometry.setAttribute("position", position);
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  // Draw after the opaque weather sky. Local terrain still wins depth.
  // WeatherSky and this haze use the same linear horizon color.
  const material = new MeshBasicMaterial({
    vertexColors: true, side: DoubleSide, transparent: true, depthWrite: false,
    fog: false, toneMapped: false,
  });
  material.forceSinglePass = true;
  const mesh = new Mesh(geometry, material);
  mesh.name = "regional-mountain-horizon";
  mesh.renderOrder = -90; // just after the star field
  mesh.raycast = () => {};
  mesh.frustumCulled = false;
  mesh.visible = false;
  const bridge = createBridgeHorizon();
  mesh.add(bridge.group);

  // Resample in small slices during travel, never on a stationary camera
  // turn. Only publish complete rings so no sweep appears across the sky.
  const anchor = new Vector3();
  const next = new Float32Array(count);
  let cursor = 0, ready = false, blend = 0;
  function update(eye: Vector3, fog: Scene["fog"], seconds: number) {
    mesh.position.copy(eye);
    const range = fog && "far" in fog ? fog.far : 930;
    const visibility = Math.min(1, Math.max(0, (range - 250) / 600));
    mesh.visible = ready && visibility > 0;
    bridge.update(eye, fog, visibility);
    if (!visibility) return; // submerged or dense marine layer
    if (fog) material.color.copy(fog.color);
    material.opacity = visibility;
    const distance = Math.hypot(eye.x - anchor.x, eye.z - anchor.z);
    const climb = Math.abs(eye.y - anchor.y);
    if (distance > 1200 || climb > 100) {
      mesh.visible = ready = false;
      cursor = 0;
      blend = 0;
    }
    if (cursor === bearings && !blend && (distance >= 240 || climb >= 15)) cursor = 0;
    if (cursor === 0) anchor.copy(eye);
    if (cursor < bearings) {
      const end = Math.min(cursor + 32, bearings);
      for (; cursor < end; cursor++) {
        for (let b = 0; b < bands.length; b++) {
          next[b * bearings + cursor] = ridge(anchor, dx[cursor], dz[cursor], bands[b]);
        }
      }
      if (cursor < bearings) return;
      blend = ready ? .7 : 0;
      mesh.visible = ready = true;
    } else if (!blend) return;
    const t = blend > 0 ? Math.min(1, seconds / blend) : 1;
    for (let i = 0; i < count; i++) {
      const top = 6 * i + 4;
      positions[top] += (next[i] - positions[top]) * t;
    }
    position.needsUpdate = true;
    blend = Math.max(0, blend - seconds);
  }
  return { mesh, update, dispose() { bridge.dispose(); geometry.dispose(); material.dispose(); } };
}
