import { DataTexture, Mesh, MeshStandardMaterial, type Object3D } from "three";

export type FireSignalState = {
  headlights?: boolean;
  highBeam?: boolean;
  braking?: boolean;
  reverse?: boolean;
  left?: boolean;
  right?: boolean;
  hazards?: boolean;
  warning?: boolean;
  work?: boolean;
  reducedMotion?: boolean;
};

const mounted = new WeakSet<Object3D>();

// The fixed bank and telescoping tip share one set of circuits. Their factory
// UV rows select channels without adding a draw per bulb. All on/off data is
// isolated per displayed clone. No scene lights or frame loop are created here.
export function fireSignals(root: Object3D) {
  const body = root.getObjectByName("fittings");
  const tip = root.getObjectByName("ladder_fly_3_fittings");
  if (body?.userData.responseOptics !== "body" || mounted.has(body) ||
      !(tip instanceof Mesh) || tip.userData.responseOptics !== "ladder" ||
      tip.parent?.name !== "ladder_fly_3") return;
  const banks = body.children.filter((node): node is Mesh =>
    node instanceof Mesh && node.material instanceof MeshStandardMaterial &&
    node.material.name === "fire_lenses");
  const fixed = banks[0];
  if (banks.length !== 1 || !fixed || !(fixed.material instanceof MeshStandardMaterial) || fixed.material !== tip.material ||
      fixed.geometry.getAttribute("uv")?.count !== 1400 ||
      tip.geometry.getAttribute("uv")?.count !== 48) return;
  const original: MeshStandardMaterial = fixed.material;
  const lamp = original.clone();
  const pixels = new Uint8Array(8 * 16 * 4);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
  const signals = new DataTexture(pixels, 8, 16);
  signals.name = "Aerial 08 circuits";
  signals.needsUpdate = true;
  lamp.emissiveMap = signals;
  lamp.emissive.setRGB(1, 1, 1);
  lamp.emissiveIntensity = 3;
  fixed.material = tip.material = lamp;
  mounted.add(body);

  let warningClock = 0, indicatorClock = 0;
  let dirty = false, disposed = false;
  function set(row: number, rgb: number, begin = 0, end = 8) {
    const r = rgb >> 16, g = (rgb >> 8) & 255, b = rgb & 255;
    const start = (row * 8 + begin) * 4;
    if (pixels[start] === r && pixels[start+1] === g && pixels[start+2] === b) return;
    for (let i = start; i < (row * 8 + end) * 4; i += 4) {
      pixels[i] = r;
      pixels[i + 1] = g;
      pixels[i + 2] = b;
    }
    dirty = true;
  }
  function update(deltaSeconds: number, s: FireSignalState) {
    if (disposed || !Number.isFinite(deltaSeconds) || deltaSeconds < 0) return false;
    const warning = !!s.warning;
    const left = !!(s.hazards || s.left), right = !!(s.hazards || s.right);
    const active = !!(s.headlights || s.highBeam);
    const flash = !s.reducedMotion;
    warningClock = warning && flash ? (warningClock + deltaSeconds) % 1.2 : 0;
    indicatorClock = (left || right) && flash ? (indicatorClock + deltaSeconds) % .84 : 0;
    const a = warning && (!flash || warningClock < .6);
    const b = warning && (!flash || warningClock >= .6);
    const blink = indicatorClock < .42;
    dirty = false;
    set(0, s.highBeam ? 0xfff9dd : active ? 0x6c5834 : 0);
    set(1, s.highBeam ? 0xa2a08a : 0);
    set(2, s.reverse ? 0xaab9cb : 0, 0, 2);
    set(2, s.braking ? 0xe30902 : active ? 0x300100 : 0, 2);
    set(3, left && blink ? 0xfc4601 : 0);
    set(4, right && blink ? 0xfc4601 : 0);
    set(5, active ? 0x481600 : 0);
    set(6, s.work ? 0x89959f : 0);
    set(7, a ? (flash ? 0xff0702 : 0x830703) : 0);
    set(8, b ? (flash ? 0x041bff : 0x03137c) : 0);
    set(9, a && flash ? 0x8f979a : 0);
    set(10, b && flash ? 0x8f979a : 0);
    set(11, s.hazards && blink ? 0x4d0200 : 0);
    set(12, s.work ? 0xbec0ad : 0);
    if (dirty) signals.needsUpdate = true;
    return flash && (warning || left || right);
  }

  return {
    update,
    reset() { update(0, {}); },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (fixed.material === lamp) fixed.material = original;
      if (tip.material === lamp) tip.material = original;
      signals.dispose();
      lamp.dispose();
      mounted.delete(body);
    },
  };
}
