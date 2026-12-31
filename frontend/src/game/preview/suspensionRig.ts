import {shift,settle,type Tune} from '../../vehicles/tuning/geometry.ts';
import { Box3, Matrix4, Vector3, type Object3D, type Mesh } from "three";
import { compactHydraulics, shortHydraulics, type Stance } from "../../net/suspensionKits.ts";

const corners = ["FL", "FR", "RL", "RR"];
function relativeTo(root: Object3D, child: Object3D) {
  const matrix = new Matrix4();
  for (let node: Object3D | null = child; node && node !== root; node = node.parent) {
    if (node.matrixAutoUpdate) node.updateMatrix();
    matrix.premultiply(node.matrix);
  }
  return matrix;
}

// Measure once in the model frame. A preview may be scaled to zero during the garage reveal.
function centerOf(root: Object3D, wheel: Object3D) {
  const bounds = new Box3();
  wheel.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    if (mesh.geometry.boundingBox)
      bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(relativeTo(root, mesh)));
  });
  return bounds.isEmpty()
    ? new Vector3().setFromMatrixPosition(relativeTo(root, wheel))
    : bounds.getCenter(new Vector3());
}

export function suspensionRig(root: Object3D, liftShared?: (height: number) => void, modelScale = 1) {
  const nodes = new Map<string, Object3D>();
  root.traverse((node) => nodes.set(node.name.toUpperCase(), node));
  const wheels = corners.map((c) => nodes.get("WHEEL_" + c) ?? nodes.get(c + "_WHEEL"));
  if (wheels.some((w) => !w)) return null;
  const hubs = wheels.map((w) => centerOf(root, w!));
  const span = (a: number, b: number, axis: "x" | "z") => hubs[a][axis] - hubs[b][axis];
  // +X is driver left. Socket models label the negative-X wheel FL.
  const track = (Math.abs(span(0, 1, "x")) + Math.abs(span(2, 3, "x"))) / 2;
  const length = (span(0, 2, "z") + span(1, 3, "z")) / 2;
  if (track < 0.45 || Math.abs(length) < 0.9) return null;
  const center = hubs.reduce((v, h) => v.add(h), new Vector3()).multiplyScalar(0.25);
  if (root.matrixAutoUpdate) root.updateMatrix();
  const initial = root.matrix.clone(),
    auto = root.matrixAutoUpdate;
  const parts = wheels.flatMap((wheel, i) => {
    const c = corners[i];
    const caliper = nodes.get("CALIPER_" + c) ?? nodes.get(c + "_BRAKE_CALIPER");
    const targets = [wheel!];
    if (caliper && !wheel!.getObjectById(caliper.id)) targets.push(caliper);
    return targets.map((node) => {
      const local = relativeTo(root, node);
      return {
        node,
        local,
        front: i < 2, i, correction:new Matrix4(),
        inverse: relativeTo(root, node.parent!).invert(),
        base: node.matrix.clone(),
        auto: node.matrixAutoUpdate,
      };
    });
  });
  const move = new Matrix4(),
    spin = new Matrix4(),
    inverse = new Matrix4(),
    raised = new Matrix4();
  let adjusted=false,lastBump=0,elapsed=4,frequency=1.55,damping=.62;
  let preload = 0.024, compact = false;
  function fit(model:string,tune:Tune,pulse:number,rate:number) {
    compact = compactHydraulics(model);
    if (compact) hopTime = 1;
    preload = shortHydraulics(model) ? 0.015 : 0.024;
    adjusted=false;
    for(const p of parts){
      const hub=hubs[p.i],d=shift(model,tune,p.front?"front":"rear",hub.x);
      adjusted ||= !!(d.x||d.z||d.width!==1);
      p.correction.makeScale(d.width,1,1);
      p.correction.setPosition(d.x+hub.x*(1-d.width),0,d.z);
    }
    if(pulse!==lastBump && pulse)elapsed=0;
    lastBump=pulse;frequency=rate;damping=tune.damping/100;active=true;
  }
  let target: Stance = { front: 0, rear: 0, lean: 0 };
  let front = 0,
    rear = 0,
    lean = 0,
    hopTime = 1,
    lastHop = 0,
    active = false,
    lastLift = 0;
  function reset() {
    root.matrix.copy(initial);
    root.matrixAutoUpdate = auto;
    root.matrixWorldNeedsUpdate = true;
    for (const p of parts) {
      p.node.matrix.copy(p.base);
      p.node.matrixAutoUpdate = p.auto;
      p.node.matrixWorldNeedsUpdate = true;
    }
    if (lastLift) liftShared?.(0);
    front = rear = lean = lastLift = lastHop = 0;
    hopTime = 1;
    active = false;
  }
  function set(next: Stance, hop = 0) {
    target = next;
    if (!compact && hop && hop !== lastHop) hopTime = 0;
    if (!hop) hopTime = 1;
    lastHop = hop;
    active = true;
  }
  function step(delta: number, reduced = false) {
    if (!active) return false;
    const dt = Math.min(0.075, Math.max(0, delta));
    const f = reduced ? 1 : 1 - Math.exp(-dt * 9);
    const approach = (value: number, goal: number) =>
      Math.abs(value - goal) < 0.1 ? goal : value + (goal - value) * f;
    front = approach(front, target.front);
    rear = approach(rear, target.rear);
    lean = approach(lean, target.lean);
    hopTime = reduced ? 1 : Math.min(1, hopTime + dt);
    // Three phases: preload, extension and a short ballistic flight about the rear axle.
    const t = hopTime;
    const flight = Math.max(0, 4.905 * (t - 0.24) * (0.54 - t));
    const pulse =
      t < 0.13
        ? -preload * Math.sin(((t / 0.13) * Math.PI) / 2)
        : t < 0.24
          ? -preload + ((0.16 + preload) * (t - 0.13)) / 0.11
          : t < 0.54
            ? 0.16 + flight
            : t < 0.65
              ? 0.16 - (0.178 * (t - 0.54)) / 0.11
              : t < 1
                ? -0.018 * Math.exp(-12 * (t - 0.65)) * Math.cos(27 * (t - 0.65))
                : 0;
    elapsed=reduced?4:Math.min(4,elapsed+dt);
    const motion=elapsed<4?settle(elapsed,frequency,damping)*.001:0;
    // Stance, preload and flight are physical metres, but hub matrices
    // live in the original export frame. Convert before solving travel.
    const a = (motion + front * 0.001 + (t < 1 ? pulse - front * 0.001 * Math.min(1, t / 0.13, (1 - t) / 0.35) : 0)) / modelScale;
    const b = (motion + rear * 0.001) / modelScale;
    const roll = Math.asin((2 * lean * 0.001) / (track * modelScale));
    const pitch = -Math.asin((a - b) / length / Math.cos(roll));
    move
      .makeTranslation(center.x, center.y + (a + b) * 0.5, center.z)
      .multiply(spin.makeRotationZ(roll))
      .multiply(spin.makeRotationX(pitch))
      .multiply(spin.makeTranslation(-center.x, -center.y, -center.z));
    root.matrixAutoUpdate = false;
    root.matrix.multiplyMatrices(initial, move);
    root.matrixWorldNeedsUpdate = true;
    inverse.copy(move).invert();
    raised.copy(inverse).multiply(spin.makeTranslation(0, flight / modelScale, 0));
    for (const p of parts) {
      p.node.matrixAutoUpdate = false;
      p.node.matrix
        .copy(p.inverse)
        .multiply(p.front ? raised : inverse)
        .multiply(p.correction)
        .multiply(p.local);
      p.node.matrixWorldNeedsUpdate = true;
    }
    if (lastLift !== flight) liftShared?.(flight);
    lastLift = flight;
    active = front !== target.front || rear !== target.rear || lean !== target.lean || t < 1 || elapsed<4;
    if (!active && !adjusted && !front && !rear && !lean) reset();
    return active;
  }
  return { set, step, reset, fit };
}
