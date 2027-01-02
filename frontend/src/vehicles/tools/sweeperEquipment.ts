import { Mesh, MeshStandardMaterial, type Object3D } from "three";

type Signals = {
  sweeping: boolean;
  headlights: boolean;
  braking: boolean;
  warning: boolean;
  reducedMotion?: boolean;
};

const mounted = new WeakSet<Object3D>();

// One controller per displayed clone. The caller owns admission, motion and wheel poses.
export function sweeperEquipment(root: Object3D) {
  const find = (name: string) => root.getObjectByName(name);
  const body = find("sweeper_body"), left = find("brush_L"), right = find("brush_R");
  if (!body || !left || !right || !body.parent || left.parent !== body.parent ||
      right.parent !== body.parent || mounted.has(body)) return;
  for (const [brush, x] of [[left, -.662], [right, .662]] as const) {
    const p = brush.position;
    if (Math.abs(p.x-x) > .001 || Math.abs(p.y-.34) > .001 || Math.abs(p.z-1.67) > .001) return;
  }
  function lens(name: string) {
    const node = find(name);
    if (node instanceof Mesh && node.parent === body?.parent &&
        node.material instanceof MeshStandardMaterial) return node;
  }
  const pairs = [
    [lens("beacon_L"), lens("beacon_R"), 0xff8905],
    [lens("headlight_L"), lens("headlight_R"), 0xfff5ca],
    [lens("taillight_L"), lens("taillight_R"), 0xff301b],
  ] as const;
  if (pairs.some(([a,b]) => !a || !b || a.material !== b.material)) return;
  const banks = pairs.map(([a,b,color]) => {
    const original: MeshStandardMaterial = a!.material;
    const material = original.clone();
    material.emissive.set(color);
    material.emissiveIntensity = 0;
    a!.material = b!.material = material;
    return { material, release() {
      if (a!.material === material) a!.material = original;
      if (b!.material === material) b!.material = original;
      material.dispose();
    }};
  });
  const [warning,head,tail] = banks;
  const startL = left.rotation.y, startR = right.rotation.y;
  let phase = 0, clock = 0, disposed = false;
  mounted.add(body);
  return {
    update(delta: number, s: Signals) {
      if (disposed || !Number.isFinite(delta) || delta < 0) return false;
      const elapsed = Math.min(.1, delta);
      if (s.sweeping) {
        phase = (phase + elapsed*2.9) % (Math.PI*2);
        left.rotation.y = startL + phase;
        right.rotation.y = startR - phase;
      }
      const pulse = s.warning && !s.reducedMotion;
      clock = pulse ? (clock + elapsed) % 1.4 : 0;
      warning.material.emissiveIntensity = !s.warning ? 0 :
        pulse ? .22 + 1.18*Math.cos(clock*Math.PI/1.4)**2 : .85;
      head.material.emissiveIntensity = s.headlights ? .86 : 0;
      tail.material.emissiveIntensity = s.braking ? 1.25 : s.headlights ? .24 : 0;
      return s.sweeping || pulse;
    },
    reset() {
      if (disposed) return;
      left.rotation.y = startL;
      right.rotation.y = startR;
      clock = phase = 0;
      for (const bank of banks) bank.material.emissiveIntensity = 0;
    },
    dispose() {
      if (disposed) return;
      left.rotation.y = startL;
      right.rotation.y = startR;
      for (const bank of banks) bank.release();
      disposed = true;
      mounted.delete(body);
    },
  };
}
