import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import path from "node:path";
import test from "node:test";
import { Box3, Group, PerspectiveCamera, Vector3 } from "three";

const loader = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.startsWith(".") && !path.extname(specifier) ? `${specifier}.ts` : specifier, context);
  },
});
let prepareBrzInstrumentDetail, bindCockpitBlocker, projectCockpitPanel;
try {
  ({ prepareBrzInstrumentDetail } = await import("../src/vehicles/cockpit/brzInstrumentDetail.ts"));
  ({ bindCockpitBlocker, projectCockpitPanel } = await import("../src/vehicles/cockpit/cockpitProjection.ts"));
} finally {
  loader.deregister();
}

function host() {
  return {
    children: new Set(),
    appendChild(canvas) { canvas.remove(); this.children.add(canvas); canvas.parentElement = this; },
  };
}

function face(left, right, top, bottom) {
  const writes = [];
  let reads = 0;
  const corners = [[left, top], [right, top], [left, bottom], [right, bottom]].map(([x, y]) => {
    const point = new Vector3(x, y, .44);
    Object.defineProperty(point, "x", { get() { reads++; return x; } });
    return point;
  });
  const style = new Proxy({}, {
    set(target, key, value) { writes.push(key); return Reflect.set(target, key, value); },
  });
  return {
    writes,
    canvas: {
      style, parentElement: null, setAttribute() {},
      remove() { this.parentElement?.children.delete(this); this.parentElement = null; },
    },
    material: { color: { r: 1 } },
    corners, get reads() { return reads; },
  };
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} differs from ${expected}`);
}

function matrix(value) {
  assert.match(value, /^matrix3d\(.+\)$/);
  const entries = value.slice(9, -1).split(",").map(Number);
  assert.equal(entries.length, 16);
  return entries;
}

function setup(t, { extraPods = [], withBounds = true } = {}) {
  const size = { width: 844, height: 390 }, eye = [.36, .988, -.105];
  const root = new Group(), camera = new PerspectiveCamera(75, size.width / size.height, .05, 100);
  const parent = host(), dial = face(.49, .23, .82, .70), pod = face(.15, .06, .94, .85);
  if (withBounds) dial.bounds = new Box3(new Vector3(.23, .70, .439), new Vector3(.49, .82, .441));
  const detail = prepareBrzInstrumentDetail(dial, [pod, ...extraPods]);
  t.after(() => detail.dispose());
  const pose = (x, z, yaw) => {
    root.position.set(x, .43, z); root.rotation.y = yaw;
    root.updateMatrixWorld(true);
    camera.position.copy(root.localToWorld(new Vector3(...eye)));
    camera.lookAt(root.localToWorld(new Vector3(.36, .76, .44)));
    camera.updateMatrixWorld(true);
  };
  pose(-57.2, -270, 0);
  const frame = ({ steer = 0, lift = .051, owner = parent, gauges = true, driver = true } = {}) => {
    const compact = detail.project(root, camera, size, driver, Boolean(owner && gauges));
    detail.show(owner, eye, steer, lift);
    return compact;
  };
  const projected = item => projectCockpitPanel(root, camera, item.corners, size);
  const check = item => {
    const panel = projected(item), style = item.canvas.style;
    assert.ok(panel.visible);
    assert.equal(style.display, "block");
    // Combining model, view and lens matrices changes floating-point rounding.
    const expected = matrix(panel.transform);
    matrix(style.transform).forEach((entry, i) => near(entry, expected[i]));
    for (const dimension of ["width", "height"]) {
      assert.match(style[dimension], /px$/);
      near(Number(style[dimension].slice(0, -2)), panel[dimension]);
    }
  };
  return { root, camera, frame, size, parent, dial, pod, pose, check, projected, detail };
}

test("unchanged instrument glass and a camera moving with the chassis cause no further style writes", t => {
  const { camera, frame, size, dial, pod, pose, check } = setup(t);
  assert.equal(frame(), true);
  check(dial); check(pod);
  const baseline = [dial.reads, pod.reads];
  dial.writes.length = pod.writes.length = 0;
  for (let i = 0; i < 30; i++) frame();
  for (let i = 1; i <= 90; i++) {
    pose(-57.2 + i * .013, -270 + i * .32, i * .02);
    frame();
  }
  assert.deepEqual([dial.reads, pod.reads], baseline, "stable poses skip corner projection entirely");
  assert.equal(dial.writes.length, 0);
  assert.equal(pod.writes.length, 0);
  dial.material.color.r = .45;
  frame();
  assert.deepEqual(dial.writes, ["filter"]);
  assert.equal(pod.writes.length, 0);
  assert.match(dial.canvas.style.filter, /^brightness/);

  // Independent changes to view, lens and CSS size must each invalidate the fit.
  camera.rotateY(.08); camera.updateMatrixWorld(true);
  frame(); check(dial); check(pod);
  camera.fov = 62; camera.updateProjectionMatrix();
  frame(); check(dial); check(pod);
  size.width *= 3; size.height *= 3;
  assert.equal(frame(), false);
  check(dial); check(pod);
});

test("occlusion, owner replacement and hidden pods stay current through changes of view", t => {
  const { camera, frame, parent, dial, pod, check, detail } = setup(t);
  frame();
  frame({ steer: .5 });
  assert.equal(dial.canvas.style.display, "none");
  assert.equal(detail.clusterInView, true, "the mesh still needs fresh readings behind the wheel");
  check(pod);
  frame({ lift: .07 });
  assert.equal(dial.canvas.style.display, "none");
  frame({ gauges: false });
  check(dial);
  assert.equal(pod.canvas.style.display, "none");
  camera.rotateY(.11); camera.updateMatrixWorld(true);
  frame({ gauges: false });
  frame(); check(pod);
  frame({ owner: null, driver: false });
  for (const item of [dial, pod]) assert.equal(item.canvas.style.display, "none");
  const next = host();
  frame({ owner: next });
  check(dial); check(pod);
  assert.equal(parent.children.size, 0);
  assert.equal(next.children.size, 2);
});

test("the cluster skips only wholly offscreen poses and resumes on the first sliver of physical glass", t => {
  const { root, camera, frame, dial, projected, check, detail } = setup(t);
  frame();
  const center = projected(dial);
  camera.setViewOffset(844, 390, 520, 0, 844, 390);
  frame();
  assert.equal(detail.clusterInView, false);
  const reads = dial.reads;
  for (let i = 0; i < 10; i++) {
    frame();
    assert.equal(detail.clusterInView, false);
  }
  assert.equal(dial.reads, reads, "the hidden pose stays cached");
  frame({ driver: false });
  assert.equal(detail.clusterInView, true, "leaving the driver view releases its culling decision");
  frame();
  assert.equal(detail.clusterInView, false);

  // Move the projected midplane just outside the left edge. The installed
  // face has depth, so the nearer edge can still be inside the frustum.
  camera.setViewOffset(844, 390, center.x + center.width + .04, 0, 844, 390);
  const glass = projected(dial);
  assert.ok(glass.x + glass.width < 0);
  const edge = new Vector3(dial.bounds.min.x, dial.bounds.max.y, dial.bounds.min.z);
  assert.ok(root.localToWorld(edge).project(camera).x > -1);
  frame({ owner: null });
  assert.equal(detail.clusterInView, true);
  assert.equal(dial.canvas.style.display, "none");
  camera.clearViewOffset();
  frame();
  assert.equal(detail.clusterInView, true);
  check(dial);
});

test("unknown cluster bounds keep the physical face updating through a turn", t => {
  const { camera, frame, dial, detail } = setup(t, { withBounds: false });
  frame();
  camera.rotateY(Math.PI); camera.updateMatrixWorld(true);
  frame();
  assert.equal(dial.canvas.style.display, "none");
  assert.equal(detail.clusterInView, true);
});

test("a close-up that fills the viewport keeps updating even when every corner is outside", t => {
  const { root, camera, frame, dial, detail } = setup(t);
  camera.fov = 8; camera.updateProjectionMatrix();
  for (const corner of dial.corners) {
    const p = root.localToWorld(corner.clone()).project(camera);
    assert.ok(Math.abs(p.x) > 1 || Math.abs(p.y) > 1);
  }
  frame();
  assert.equal(detail.clusterInView, true);
  camera.rotateY(Math.PI); camera.updateMatrixWorld(true);
  frame();
  assert.equal(detail.clusterInView, false, "the entire cluster is behind the eye");
});

test("a moving head turn clips individual pods early and restores each face on its first visible frame", t => {
  const extra = [face(.046, -.044, .94, .85), face(-.058, -.148, .94, .85)];
  const { camera, frame, dial, pod, pose, projected, check } = setup(t, { extraPods: extra });
  camera.setViewOffset(844, 390, 228, 0, 844, 390);
  const items = [dial, pod, ...extra];
  frame();
  items.forEach(check);
  for (const [i, yaw] of [.5, .7, .9, .65, .4, -.6, -.72, -.3, 0].entries()) {
    pose(-57 + i * .18, -270 + i * .34, i * .03);
    camera.rotateY(yaw); camera.updateMatrixWorld(true);
    const before = pod.reads;
    frame();
    if (yaw === .7) {
      // Only the upper right corner is outside the view at this angle.
      assert.equal(pod.reads - before, 1);
      const reads = pod.reads;
      frame();
      assert.equal(pod.reads, reads, "a clipped result is cached while the camera is still");
    }
    for (const item of items) {
      if (projected(item).visible) check(item);
      else assert.equal(item.canvas.style.display, "none");
    }
  }
  items.forEach(check);
});

function mockWindow(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  const events = new EventTarget();
  let scheduled;
  globalThis.window = Object.assign(events, {
    requestAnimationFrame(callback) { scheduled = callback; return 1; },
    cancelAnimationFrame() { scheduled = undefined; },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else delete globalThis.window;
  });
  return () => {
    events.dispatchEvent(new Event("resize"));
    scheduled();
  };
}

test("a valid cluster keeps its scale hysteresis through clipping and HUD occlusion", t => {
  mockWindow(t);
  const { camera, frame, size, dial, projected, check, detail } = setup(t);
  function fit(width, visible, compact, inView = true) {
    size.width *= width / projected(dial).width;
    const panel = projected(dial);
    near(panel.width, width);
    assert.ok(panel.transform);
    assert.equal(panel.visible, visible);
    assert.equal(frame(), compact);
    assert.equal(detail.clusterInView, inView);
    if (visible) check(dial);
    else assert.equal(dial.canvas.style.display, "none");
  }
  fit(305, true, true);
  camera.setViewOffset(844, 390, 520, 0, 844, 390);
  fit(330, false, false, false);
  camera.setViewOffset(844, 390, 400, 0, 844, 390);
  fit(305, false, false);
  camera.clearViewOffset();
  fit(305, true, false);

  const release = bindCockpitBlocker("cluster-scale", {
    isConnected: true,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: size.width, height: size.height }),
  });
  try {
    fit(280, false, true);
    fit(305, false, true);
  } finally { release(); }
  fit(305, true, true);
});

test("a stationary dashboard follows blocker mount, resize and removal without frame-time DOM measurement", t => {
  const resize = mockWindow(t);
  const { frame, dial, pod, projected } = setup(t);
  frame();
  const first = projected(dial), second = projected(pod);
  let bounds = first, reads = 0;
  const release = bindCockpitBlocker("instrument-test", {
    isConnected: true,
    getBoundingClientRect() { reads++; return { left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height }; },
  });
  try {
    for (let i = 0; i < 15; i++) frame();
    assert.equal(reads, 1);
    assert.equal(dial.canvas.style.display, "none");
    assert.equal(pod.canvas.style.display, "block");
    bounds = second;
    resize();
    frame();
    assert.equal(reads, 2);
    assert.equal(dial.canvas.style.display, "block");
    assert.equal(pod.canvas.style.display, "none");
  } finally { release(); }
  frame();
  assert.equal(pod.canvas.style.display, "block");
});
