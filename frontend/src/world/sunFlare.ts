import { Color, DataTexture, LinearFilter, Vector3, Vector4, type PerspectiveCamera } from "three";
import { Lensflare, LensflareElement } from "three/examples/jsm/objects/Lensflare.js";
import type { WorldSun } from "./sunlight.ts";

function flareTexture(halo: boolean) {
  const size = halo ? 128 : 64;
  const bytes = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const radius = Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1);
    const mask = halo ? Math.exp(-radius * radius * 9) * Math.max(0, 1 - radius)
      : Math.exp(-(((radius - .59) / .12) ** 2)) * .21 + Math.max(0, 1 - radius / .63) * .11;
    const i = 4 * (y * size + x);
    bytes[i] = bytes[i + 1] = bytes[i + 2] = 255;
    bytes[i + 3] = Math.round(255 * mask);
  }
  const texture = new DataTexture(bytes, size, size);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  texture.name = halo ? "sun-flare-halo" : "sun-flare-ghost";
  return texture;
}

/** One halo and two faint lens ghosts. Three's 16×16 depth-occlusion probe
 * tests the already rendered scene, including alpha-tested leaves. No scene
 * capture, render target or screen-wide postprocessing pass is added. */
export function createSunFlare() {
  const object = new Lensflare();
  object.name = "world-sun-flare";
  object.visible = false;
  const elements = [
    new LensflareElement(flareTexture(true), 150, 0, new Color()),
    new LensflareElement(flareTexture(false), 42, .38, new Color()),
    new LensflareElement(flareTexture(false), 68, .73, new Color()),
  ];
  elements.forEach(element => object.addElement(element));
  const sizes = [150, 42, 68];
  const tints = [new Color("#fff0cb"), new Color("#d9e9dc"), new Color("#d9e1ef")];
  const direction = new Vector3(), eye = new Vector3(), projected = new Vector3(), viewport = new Vector4();
  let intensity = 0, disposed = false;
  const report = object.userData.sunFlare = {
    strength: 0, cloudTransmission: 1, rendered: false, lastCamera: "", depthProbePixels: 256, elementCount: elements.length,
    direction: [0, 1, 0], disposed: false,
  };
  const draw = object.onBeforeRender;
  object.onBeforeRender = function (renderer, scene, camera, geometry, material, group) {
    report.rendered = false;
    report.lastCamera = camera.uuid;
    const perspective = camera as PerspectiveCamera;
    if (disposed || intensity <= .0001 || !perspective.isPerspectiveCamera) return;
    renderer.getCurrentViewport(viewport);
    if (viewport.z < 32 || viewport.w < 32) return;
    // Recompute for the camera which actually renders this pass. Mirrors and
    // offscreen views may use another eye/viewport after the main useFrame.
    camera.getWorldPosition(eye);
    this.position.copy(eye).addScaledVector(direction, perspective.far * .96);
    this.updateMatrixWorld();
    projected.copy(this.position).applyMatrix4(camera.matrixWorldInverse);
    if (projected.z >= 0) return;
    projected.applyMatrix4(camera.projectionMatrix);
    const edge = Math.max(Math.abs(projected.x), Math.abs(projected.y));
    const fade = Math.max(0, Math.min(1, (1 - edge) / .16));
    if (fade === 0) return;
    const scale = Math.min(1.5, viewport.w / 720);
    elements.forEach((element, i) => {
      element.color.copy(tints[i]).multiplyScalar(intensity * fade * (i ? .52 : 1));
      element.size = sizes[i] * scale;
    });
    draw.call(this, renderer, scene, camera, geometry, material, group);
    report.rendered = true;
  };
  return {
    object,
    textures: elements.map(element => element.texture),
    update(sun: WorldSun, strength: number, transmission = 1) {
      report.cloudTransmission = transmission;
      intensity = Math.max(0, strength * transmission);
      direction.fromArray(sun.direction);
      report.direction = [...sun.direction];
      report.strength = intensity;
      report.rendered = false;
      object.visible = !disposed && intensity > .0001;
    },
    dispose() {
      if (disposed) return;
      disposed = report.disposed = true;
      object.visible = false;
      object.dispose();
      if (Array.isArray(object.material)) object.material.forEach(material => material.dispose());
      else object.material.dispose();
    },
  };
}
