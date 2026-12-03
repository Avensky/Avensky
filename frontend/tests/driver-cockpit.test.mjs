import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3 } from 'three';
import { bindCockpitTarget, bindDriverCockpit, projectCockpitTarget, projectCockpitPanel,
  useDriverCockpit } from '../src/vehicles/cockpit/cockpitProjection.ts';
import { prepareBrzSteering } from '../src/vehicles/cockpit/brzCockpitRig.ts';
import { GARAGE_STATIONS, garageControlTargets } from '../src/game/preview/garageStations.ts';
import { starterDriverCameraPreset } from '../src/utils/starterDriverCamera.ts';

const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-8, `${message ?? ''}: ${a} != ${b}`);
const rectangle = (visible = true) => ({ x: 100, y: 200, width: 80, height: 80, visible });
const projections = () => Object.fromEntries(['wheel', 'lights', 'wipers', 'cruise', 'instruments'].map(key => [key, rectangle()]));

test('projected controls follow the car and retain minimum targets across viewport sizes', () => {
  const root = new Group(), camera = new PerspectiveCamera(60, 1, .05, 100);
  root.position.set(12, .5, -20); root.rotation.y = .7;
  root.updateWorldMatrix(true, true);
  camera.position.copy(root.position);
  camera.lookAt(root.localToWorld(new Vector3(0, 0, 1)));
  camera.updateWorldMatrix(true, false);
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 720 }, { width: 2560, height: 1080 }]) {
    camera.aspect = viewport.width / viewport.height; camera.updateProjectionMatrix();
    const rect = projectCockpitTarget(root, camera, new Vector3(0, 0, 2), .025, viewport);
    assert.equal(rect.visible, true);
    assert.ok(rect.width >= 44 && rect.height >= 44);
    near(rect.x + rect.width / 2, viewport.width / 2, 'horizontal center');
    near(rect.y + rect.height / 2, viewport.height / 2, 'vertical center');
  }
});

test('behind-eye, offscreen and excessively close controls leave the fallback available', () => {
  const root = new Group(), camera = new PerspectiveCamera(60, 16 / 9, .05, 100);
  root.updateWorldMatrix(true, true);
  camera.lookAt(0, 0, 1); camera.updateWorldMatrix(true, false);
  const viewport = { width: 1280, height: 720 };
  for (const [point, radius] of [
    [new Vector3(0, 0, -1), .1],
    [new Vector3(20, 0, 2), .1],
    [new Vector3(0, 20, 2), .1],
    [new Vector3(0, 0, .06), .5],
  ]) assert.equal(projectCockpitTarget(root, camera, point, radius, viewport).visible, false);
});

test('small head units keep three 44px targets and reject offscreen or overlapping controls', () => {
  const root = new Group(), camera = new PerspectiveCamera(60, 844 / 390, .05, 100);
  root.updateWorldMatrix(true, true);
  camera.lookAt(0, 0, 1); camera.updateWorldMatrix(true, false);
  const viewport = { width: 844, height: 390 };
  const corners = [new Vector3(.125, .045, .6), new Vector3(-.12, .045, .6),
    new Vector3(.125, -.045, .6), new Vector3(-.12, -.045, .6)];
  const compact = projectCockpitPanel(root, camera, corners, viewport);
  assert.equal(compact.visible, true);
  assert.equal(compact.width, 144);
  assert.equal(compact.height, 44);
  assert.equal(projectCockpitPanel(root, camera, corners, viewport, [compact]).visible, false, 'never cover a wheel or pedal');
  assert.equal(projectCockpitPanel(root, camera, corners.map(p => p.clone().add(new Vector3(1, 0, 0))), viewport).visible, false);
  assert.equal(projectCockpitPanel(root, camera, corners.map(p => p.clone().multiplyScalar(-1)), viewport).visible, false);
  const large = projectCockpitPanel(root, camera, corners.map(p => new Vector3(p.x * 1.5, p.y * 2, .6)), { width: 1280, height: 720 });
  assert.equal(large.visible, true);
  assert.ok(large.height >= 96, 'large face can show a real readout and the full tab row');
});

test('console readiness follows visibility and large readouts never hide fallback after owner disposal', () => {
  const owner = bindDriverCockpit('driver');
  try {
    const targets = { ...projections(), console: { x: 500, y: 400, width: 144, height: 44, visible: true } };
    owner.update(true, targets, true);
    assert.equal(useDriverCockpit.getState().console, true);
    assert.equal(useDriverCockpit.getState().consoleReadout, false);
    targets.console.height = 120;
    owner.update(true, targets, true);
    assert.equal(useDriverCockpit.getState().consoleReadout, true);
    targets.console.visible = false;
    owner.update(true, targets, true);
    assert.equal(useDriverCockpit.getState().console, false);
    assert.equal(useDriverCockpit.getState().consoleReadout, false);
  } finally { owner.dispose(); }
  assert.equal(useDriverCockpit.getState().console, false);
});

test('measured FR-S controls fit the raised landscape view and preserve portrait fallbacks', () => {
  const model = new Group(); model.updateWorldMatrix(true, true);
  const station = GARAGE_STATIONS.brz, points = garageControlTargets(station);
  const corners = [[.125,.755,.386],[-.12,.755,.386],[.125,.665,.360],[-.12,.665,.360]].map(p => new Vector3(...p));
  const gaugeCorners = [[.156,.831,.389],[-.154,.831,.389],[.156,.757,.369],[-.154,.757,.369]].map(p => new Vector3(...p));
  const overlap = (a,b) => a.visible && b.visible && a.x < b.x+b.width && a.x+a.width > b.x && a.y < b.y+b.height && a.y+a.height > b.y;
  for (const [width,height] of [[844,390],[1280,720],[390,844],[568,320]]) {
    const viewport = { width, height }, aspect = width / height, fov = 75;
    const view = starterDriverCameraPreset('FIRST_PERSON','brz',false,{ aspect, fov });
    const camera = new PerspectiveCamera(fov, aspect, .05, 100);
    camera.position.fromArray(view.offset); camera.lookAt(new Vector3(...view.targetOffset)); camera.updateWorldMatrix(true,false);
    const project = (point,radius,minimum) => projectCockpitTarget(model,camera,new Vector3(...point),radius,viewport,minimum);
    const wheel = project(station.rim,.153,80);
    const controls = [wheel, project(points.signal,.025), project(points.wipers,.025), project(points.cruise,.022), project([.36,.76,.44],.035)];
    const console = projectCockpitPanel(model,camera,corners,viewport,controls);
    const gauges = projectCockpitPanel(model,camera,gaugeCorners,viewport,[...controls,console]);
    if (aspect < 1) {
      assert.equal(wheel.visible,false,'portrait retains the floating wheel');
      assert.equal(console.visible,false,'an offscreen center face retains its floating utility access');
      continue;
    }
    assert.equal(wheel.visible,true,`${width}×${height} physical wheel`);
    assert.equal(console.visible,true,`${width}×${height} compact console`);
    assert.ok(wheel.x + wheel.width / 2 < width * .3,'wheel stays in left-thumb reach');
    for (const control of controls) assert.equal(overlap(console,control),false,'console clears every steering/column target');
    assert.equal(overlap(console,gauges),false,'readings and head-unit tabs never share a touch target');
    // The current right-hand foot row uses 3 pedal widths + 8px gaps + 72px
    // assist bank + 5px gap. Full browser/device layout remains a separate check.
    const compact = height <= 500, footWidth = 3 * (compact ? 48 : 54) + 8 + 72 + 5, footHeight = compact ? 51 : 73.5;
    const foot = { x:width-10-footWidth, y:height-8-footHeight, width:footWidth, height:footHeight, visible:true };
    assert.equal(overlap(wheel,foot),false);
    assert.equal(overlap(console,foot),false);
    assert.equal(overlap(gauges,foot),false);
  }
});

test('HUD replacements require visible instruments and a complete reachable stalk group', () => {
  const owner = bindDriverCockpit('driver');
  try {
    const targets = projections();
    owner.update(true, targets, true);
    assert.equal(useDriverCockpit.getState().wheel, true);
    assert.equal(useDriverCockpit.getState().instruments, true);
    assert.equal(useDriverCockpit.getState().stalks, true);
    targets.instruments.visible = false;
    targets.wipers.visible = false;
    owner.update(true, targets, true);
    assert.equal(useDriverCockpit.getState().wheel, true);
    assert.equal(useDriverCockpit.getState().instruments, false, 'an offscreen physical cluster must not hide the HUD');
    assert.equal(useDriverCockpit.getState().stalks, false, 'losing one stalk must retain accessible stalk controls');
    owner.update(true, projections(), false);
    assert.equal(useDriverCockpit.getState().instruments, false, 'missing authored instruments keep the HUD');
    owner.update(false, projections(), true);
    assert.equal(useDriverCockpit.getState().wheel, false);
    assert.equal(useDriverCockpit.getState().instruments, false);
    assert.equal(useDriverCockpit.getState().stalks, false);
  } finally { owner.dispose(); }
});

test('late DOM targets use current projections and stale rig cleanup cannot claim a replacement', () => {
  const first = bindDriverCockpit('old-driver');
  const element = { hidden: false, style: {} };
  try {
    first.update(true, projections(), true);
    bindCockpitTarget('wheel', element);
    assert.equal(element.hidden, false);
    assert.equal(element.style.transform, 'translate3d(100px,200px,0)');
    assert.equal(element.style.width, '80px');
    const second = bindDriverCockpit('new-driver');
    try {
      const targets = projections(); targets.wheel.x = 500;
      second.update(true, targets, true);
      first.dispose(); first.update(false, {}, false);
      assert.equal(useDriverCockpit.getState().player, 'new-driver');
      assert.equal(element.style.transform, 'translate3d(500px,200px,0)');
    } finally { second.dispose(); }
    assert.equal(element.hidden, true);
    assert.equal(useDriverCockpit.getState().active, false);
  } finally {
    first.dispose();
    bindCockpitTarget('wheel', null);
  }
});

function steeringModel() {
  const model = new Group();
  model.position.set(4, 2, -1); model.rotation.y = .6;
  const parent = new Group();
  parent.rotation.y = -.2; parent.position.set(.1, .15, .2);
  model.add(parent);
  for (const [index, name] of GARAGE_STATIONS.brz.steeringParts.entries()) {
    const mesh = new Mesh(new BoxGeometry(.1, .1, .1), new MeshBasicMaterial());
    mesh.name = name; mesh.position.set(.03 * index, -.01, -.04); mesh.rotation.y = Math.PI;
    parent.add(mesh);
  }
  model.updateWorldMatrix(true, true);
  return model;
}

test('authored steering turns clockwise to the driver, preserves its pivot and restores its owned clone', () => {
  const source = steeringModel(), model = source.clone(true);
  const names = GARAGE_STATIONS.brz.steeringParts;
  const rest = names.map(name => {
    const part = model.getObjectByName(name);
    return { position: part.position.clone(), quaternion: part.quaternion.clone() };
  });
  const rig = prepareBrzSteering(model);
  assert.ok(rig);
  const center = rig.center.clone(), radius = GARAGE_STATIONS.brz.radius;
  const top = center.clone().add(new Vector3(0, 1, GARAGE_STATIONS.brz.tilt).normalize().multiplyScalar(radius));
  const samples = names.map(name => model.getObjectByName(name).worldToLocal(model.localToWorld(top.clone())));
  rig.update(.5);
  model.updateWorldMatrix(true, true);
  for (const [index, name] of names.entries()) {
    const part = model.getObjectByName(name);
    const moved = model.worldToLocal(part.localToWorld(samples[index].clone()));
    near(moved.distanceTo(center), radius, 'wheel radius is constant');
    assert.ok(moved.x < center.x, 'positive steering moves the top toward driver-right (-model X)');
    assert.ok(source.getObjectByName(name).position.equals(rest[index].position), 'cached source transforms remain untouched');
  }
  rig.dispose();
  for (const [index, name] of names.entries()) {
    const part = model.getObjectByName(name);
    assert.ok(part.position.equals(rest[index].position));
    assert.ok(part.quaternion.equals(rest[index].quaternion));
  }
});

test('missing steering parts fail closed and invalid steering returns to the authored center', () => {
  const model = steeringModel();
  const rig = prepareBrzSteering(model);
  const first = model.getObjectByName(GARAGE_STATIONS.brz.steeringParts[0]);
  const rest = first.position.clone(), rotation = first.quaternion.clone();
  rig.update(1);
  const maximum = first.quaternion.clone();
  rig.update(4);
  assert.ok(first.quaternion.equals(maximum), 'steering clamps to its supported angle');
  rig.update(NaN);
  near(first.position.distanceTo(rest), 0, 'invalid input restores the center');
  assert.ok(first.quaternion.equals(rotation));
  rig.dispose();
  model.getObjectByName(GARAGE_STATIONS.brz.steeringParts[1]).removeFromParent();
  assert.equal(prepareBrzSteering(model), undefined);
  assert.ok(first.position.equals(rest));
  assert.ok(first.quaternion.equals(rotation));
});
