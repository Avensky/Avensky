import * as T from 'three';
import { hinges } from './body.mjs';
export const limit = {
  'bumper F': 85,
  'bumper R': 85,
  'mirror L': 32,
  'mirror R': 32,
  spoiler: 48,
  'skirt R': 55,
  'skirt L': 55,
  hood: 110,
  trunk: 110,
  'door L': 135,
  'door R': 135,
};
export function damageFor(hits, key, amount) {
  if (!Number.isFinite(amount) || amount <= 0 || !Object.hasOwn(limit, key)) return false;
  hits[key] = Math.min(limit[key], (hits[key] || 0) + amount);
  return hits[key] === limit[key];
}
const V = T.Vector3;
export function impactRig(car, groups, pack, fit) {
  const hullRoot = new T.Group(),
    hulls = [],
    debug = [],
    events = [],
    detached = new Map();
  const hits = {},
    open = new Set(),
    ray = new T.Raycaster();
  car.add(hullRoot);
  const material = new T.MeshBasicMaterial({
    transparent: true,
    color: 0x62dae0,
    opacity: 0.18,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const line = new T.LineBasicMaterial({ color: 0x65eee5, depthTest: false, transparent: true, opacity: 0.52 });
  function surface(key, g) {
    const mesh = new T.Mesh(g, material);
    mesh.name = key;
    hullRoot.add(mesh);
    hulls.push(mesh);
    const wire = new T.LineSegments(new T.EdgesGeometry(g, 6), line);
    wire.renderOrder = 15;
    mesh.add(wire);
    debug.push(g, wire.geometry);
  }
  for (const [key, h] of Object.entries(pack.hulls)) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(h.vertices.flat(), 3));
    g.setIndex(h.triangles.flat());
    surface(key, g);
  }
  for (const [key, h] of Object.entries(fit)) {
    const g = new T.CylinderGeometry(h.radius, h.radius, h.width, 24);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), new V(...h.axis).normalize()));
    g.translate(...h.center);
    surface(key, g);
  }
  hullRoot.visible = false;
  const containsDetached = (group) => {
    for (let p = group; p; p = p.parent) if (detached.has(p)) return true;
    return false;
  };
  function release(key, dir) {
    const group = groups[key];
    if (!group || containsDetached(group)) return;
    const center = new T.Box3().setFromObject(group, true).getCenter(new V());
    const pivot = new T.Group();
    pivot.position.copy(car.worldToLocal(center));
    car.add(pivot);
    pivot.attach(group);
    const outward = new V().copy(pivot.position);
    outward.y = 0;
    if (key === 'hood') outward.z = 1;
    outward.normalize().multiplyScalar(1.95).addScaledVector(dir, -0.35);
    outward.y = 1.08;
    const points = [];
    group.traverseVisible((mesh) => {
      if (!mesh.isMesh) return;
      const pos = mesh.geometry.attributes.position;
      const inv = pivot.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
      for (let i = 0; i < pos.count; i++) points.push(new V().fromBufferAttribute(pos, i).applyMatrix4(inv));
    });
    detached.set(group, {
      pivot,
      v: outward,
      w: new V(1.75 * outward.z, 0.96, -1.57 * outward.x),
      age: 0,
      points,
    });
  }
  function strike(ndc, camera, amount) {
    ray.setFromCamera(ndc, camera);
    const nearest = ray.intersectObjects(hulls, false)[0];
    const targets = [];
    car.traverseVisible((o) => {
      if (o.isMesh && !hulls.includes(o) && !containsDetached(o)) targets.push(o);
    });
    const result = ray.intersectObjects(targets, false)[0];
    if (!result) return null;
    let group = result.object;
    while (group && !group.userData.zone) group = group.parent;
    const key = group?.userData.zone ?? nearest?.object.name ?? 'shell';
    const point = car.worldToLocal(result.point);
    const detachedNow = damageFor(hits, key, amount);
    if (detachedNow) release(key, ray.ray.direction);
    const record = {
      zone: key,
      hull: nearest?.object.name ?? null,
      point: point.toArray().map((v) => +v.toFixed(4)),
      severity: amount,
      total: hits[key] || 0,
      detached: detachedNow,
    };
    events.push(record);
    return record;
  }
  function step(dt, inspectHood = false, reduced = false) {
    let moving = false;
    for (const [key, [, , , axis, angle]] of Object.entries(hinges)) {
      const g = groups[key];
      if (containsDetached(g)) continue;
      const target = key === "hood" && inspectHood ? -1.18 : open.has(key) ? angle : 0;
      const a = reduced ? target : T.MathUtils.damp(g.rotation[axis], target, 10, dt);
      if (Math.abs(target - a) > 0.001) {
        moving = true;
        g.rotation[axis] = a;
      } else g.rotation[axis] = target;
    }
    for (const state of detached.values()) {
      if (state.age >= 2.5) continue;
      moving = true;
      const { v, w, pivot, points } = state;
      for (let left = dt; left > 0; left -= 1 / 90) {
        const t = Math.min(1 / 90, left);
        state.age += t;
        v.y -= 9.81 * t;
        pivot.position.addScaledVector(v, t);
        pivot.rotateX(w.x * t);
        pivot.rotateY(w.y * t);
        pivot.rotateZ(w.z * t);
        const up = new V(0, 1, 0).applyQuaternion(pivot.quaternion.clone().invert());
        let y = Infinity;
        for (const p of points) y = Math.min(y, p.dot(up));
        if (pivot.position.y + y < 0.003) {
          pivot.position.y = 0.003 - y;
          if (v.y < 0) v.y *= -0.22;
          w.multiplyScalar(0.79);
          v.x *= 0.81;
          v.z *= 0.81;
        }
      }
    }
    return moving;
  }
  function reset() {
    open.clear();
    for (const [g, s] of detached) {
      g.userData.rest.parent.add(g);
      s.pivot.removeFromParent();
    }
    detached.clear();
    for (const g of Object.values(groups)) {
      const { pos, q } = g.userData.rest;
      g.position.copy(pos);
      g.quaternion.copy(q);
    }
    for (const k of Object.keys(hits)) delete hits[k];
    events.length = 0;
  }
  return {
    strike,
    step,
    open,
    events,
    hits,
    reset,
    hullRoot,
    dispose() {
      reset();
      debug.forEach((g) => g.dispose());
      material.dispose();
      line.dispose();
    },
  };
}
