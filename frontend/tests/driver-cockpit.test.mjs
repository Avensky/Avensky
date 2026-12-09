import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3 } from 'three';
import { bindCockpitTarget, bindDriverCockpit, projectCockpitTarget, projectCockpitPanel, projectCockpitWheel, projectCockpitKeepout,
  useDriverCockpit } from '../src/vehicles/cockpit/cockpitProjection.ts';
import { bindCockpitKeepout, readCockpitKeepouts, subscribeCockpitKeepouts } from '../src/vehicles/cockpit/cockpitKeepouts.ts';
import { prepareBrzSteering } from '../src/vehicles/cockpit/brzCockpitRig.ts';
import { GARAGE_STATIONS } from '../src/game/preview/garageStations.ts';
import { placeNativeUtility } from '../src/ui/hud/utilityPlacement.ts';

const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-8, `${message ?? ''}: ${a} != ${b}`);
const capabilities = { wheel: true, instruments: true, stalks: true, console: true };
const rectangle = (visible = true) => ({ x: 100, y: 200, width: 80, height: 80, visible });
const projections = () => Object.fromEntries(['wheel', 'lights', 'wipers', 'cruise', 'instruments', 'console', 'racingGauges'].map(key => [key, rectangle()]));
const replacements = () => Object.fromEntries(Object.keys(capabilities).map(key => [key, useDriverCockpit.getState()[key]]));

function applyPanelTransform(rect, x, y) {
  const m = rect.transform.slice(9, -1).split(',').map(Number);
  const w = m[3] * x + m[7] * y + m[15];
  return { x: (m[0] * x + m[4] * y + m[12]) / w, y: (m[1] * x + m[5] * y + m[13]) / w };
}

function assertNativeCorners(rect, corners, root, camera, viewport) {
  const pixels = [[0, 0], [rect.width, 0], [0, rect.height], [rect.width, rect.height]];
  corners.forEach((point, index) => {
    const expected = point.clone().applyMatrix4(root.matrixWorld).project(camera);
    const actual = applyPanelTransform(rect, ...pixels[index]);
    near(actual.x, (expected.x + 1) * viewport.width / 2, `corner ${index} x`);
    near(actual.y, (1 - expected.y) * viewport.height / 2, `corner ${index} y`);
  });
}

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

test('behind-eye, offscreen and excessively close controls have no projected hit area', () => {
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

test('the visible wheel rim remains usable below the viewport without moving or enlarging its gesture center', () => {
  const root = new Group(), camera = new PerspectiveCamera(90, 1000 / 600, .05, 100);
  root.updateWorldMatrix(true, true); camera.lookAt(0, 0, 1); camera.updateWorldMatrix(true, false);
  const viewport = { width: 1000, height: 600 }, point = new Vector3(0, -1.2, 1);
  const rect = projectCockpitWheel(root, camera, point, .4, viewport);
  assert.equal(rect.visible, true, 'the visible upper arc still accepts steering when its center is below the viewport');
  near(rect.width, 240); near(rect.height, 240);
  near(rect.x + rect.width / 2, 500); near(rect.y + rect.height / 2, 660);
  assert.ok(rect.y + rect.height > viewport.height);
  const polygons = [...rect.clipPath.matchAll(/M([^Z]+)Z/g)].map(match => match[1].split('L').map(pair => pair.split(' ').map(Number)));
  assert.ok(polygons.length > 0);
  for (const polygon of polygons) for (const [x, y] of polygon) {
    assert.ok(rect.x + x >= 0 && rect.x + x <= viewport.width + 1e-8);
    assert.ok(rect.y + y >= 0 && rect.y + y <= viewport.height + 1e-8);
    assert.ok(Math.hypot(x - rect.width / 2, y - rect.height / 2) <= rect.width / 2 + 1e-8, 'the clip is inscribed in the physical rim');
  }
  const tiny = projectCockpitWheel(root, camera, new Vector3(0, 0, 4), .03, viewport);
  near(tiny.width, 4.5, 'physical wheel input is never inflated to a minimum button size');
  assert.equal(projectCockpitWheel(root, camera, new Vector3(0, -2, 1), .4, viewport).visible, false);
  assert.equal(projectCockpitWheel(root, camera, new Vector3(0, 0, -1), .4, viewport).visible, false);
});

test('a portrait wheel wider than the viewport retains its visible rim and physical gesture center', () => {
  const root = new Group(), viewport = {width:390,height:844};
  const camera = new PerspectiveCamera(90,viewport.width/viewport.height,.05,100);
  root.updateWorldMatrix(true,true);camera.lookAt(0,0,1);camera.updateWorldMatrix(true,false);
  const rect=projectCockpitWheel(root,camera,new Vector3(0,-.6,1),.5,viewport);
  assert.equal(rect.visible,true);assert.ok(rect.width>viewport.width);
  near(rect.x+rect.width/2,195);near(rect.y+rect.height/2,675.2);near(rect.width,422);
  const polygons=[...rect.clipPath.matchAll(/M([^Z]+)Z/g)].map(match=>match[1].split('L').map(pair=>pair.split(' ').map(Number)));
  assert.ok(polygons.length>0);
  for(const polygon of polygons)for(const [x,y]of polygon){
    assert.ok(rect.x+x>=-1e-8&&rect.x+x<=viewport.width+1e-8);
    assert.ok(rect.y+y>=-1e-8&&rect.y+y<=viewport.height+1e-8);
    assert.ok(Math.hypot(x-rect.width/2,y-rect.height/2)<=rect.width/2+1e-8);
  }
  assert.equal(projectCockpitWheel(root,camera,new Vector3(0,0,.01),.5,viewport).visible,false,'near-plane geometry cannot create a full-screen target');
});

test('small native screen targets remain exactly on the face and reject blocked or offscreen geometry', () => {
  const root = new Group(), camera = new PerspectiveCamera(60, 844 / 390, .05, 100);
  root.updateWorldMatrix(true, true);
  camera.lookAt(0, 0, 1); camera.updateWorldMatrix(true, false);
  const viewport = { width: 844, height: 390 };
  const corners = [[.075, .034, .6], [-.075, .034, .6], [.075, -.033, .58], [-.075, -.033, .58]].map(p => new Vector3(...p));
  const compact = projectCockpitPanel(root, camera, corners, viewport);
  assert.equal(compact.visible, true);
  assert.ok(compact.width < 132 && compact.height < 44, 'native pixels are never enlarged into a floating button row');
  assertNativeCorners(compact, corners, root, camera, viewport);
  assert.equal(projectCockpitPanel(root, camera, corners, viewport, [compact]).visible, false, 'never cover a wheel or pedal');
  assert.equal(projectCockpitPanel(root, camera, corners.map(p => p.clone().add(new Vector3(1, 0, 0))), viewport).visible, false);
  assert.equal(projectCockpitPanel(root, camera, corners.map(p => p.clone().multiplyScalar(-1)), viewport).visible, false);
  assert.equal(projectCockpitPanel(root, camera, [], viewport).visible, false);
});

test('the native screen homography follows all four corners through car motion, head look and viewport resize', () => {
  const root = new Group(), camera = new PerspectiveCamera(60, 1, .05, 100);
  const corners = [[.075,.034,.6],[-.075,.034,.6],[.075,-.033,.58],[-.075,-.033,.58]].map(p => new Vector3(...p));
  for (const [width,height] of [[844,390],[1280,720],[390,844],[568,320]]) {
    const viewport = { width, height };
    camera.aspect = width / height; camera.updateProjectionMatrix();
    for (let i = 0; i < 12; i++) {
      root.position.set(i * 7, Math.sin(i) * 2, -i * 3); root.rotation.set(.1 * Math.sin(i), i * .3, .08 * Math.cos(i));
      root.updateWorldMatrix(true, true);
      camera.position.copy(root.localToWorld(new Vector3(.05 * Math.sin(i), .02, -.1)));
      camera.lookAt(root.localToWorld(new Vector3(.04 * Math.cos(i), 0, .6))); camera.updateWorldMatrix(true, false);
      const rect = projectCockpitPanel(root, camera, corners, viewport);
      assert.equal(rect.visible, true, `${width}×${height}, sample ${i}`);
      assertNativeCorners(rect, corners, root, camera, viewport);
    }
    camera.lookAt(root.localToWorld(new Vector3(20, 0, .6))); camera.updateWorldMatrix(true, false);
    assert.equal(projectCockpitPanel(root, camera, corners, viewport).visible, false, 'looking away removes the native face hit target');
  }
});

test('measured mirror reservations clip the actual quad to the viewport and disappear behind the eye', () => {
  const mirror=new Group(),camera=new PerspectiveCamera(90,1000/600,.05,100),viewport={width:1000,height:600};
  camera.lookAt(0,0,1);camera.updateWorldMatrix(true,false);
  const corners=[[.3,.2,1],[-.3,.2,1],[-.3,-.2,1],[.3,-.2,1]].map(point=>new Vector3(...point));
  mirror.updateWorldMatrix(true,true);
  const centered=projectCockpitKeepout(mirror,camera,corners,viewport);
  assert.equal(centered.visible,true);near(centered.x,410);near(centered.y,240);near(centered.width,180);near(centered.height,120);
  mirror.position.set(-1.6,1.1,0);mirror.updateWorldMatrix(true,true);
  const clipped=projectCockpitKeepout(mirror,camera,corners,viewport);
  assert.equal(clipped.visible,true);near(clipped.x,890);near(clipped.y,0);near(clipped.width,110);near(clipped.height,30);
  mirror.position.set(0,0,-2);mirror.updateWorldMatrix(true,true);
  assert.equal(projectCockpitKeepout(mirror,camera,corners,viewport).visible,false);
  assert.equal(projectCockpitKeepout(mirror,camera,[],viewport).visible,false);
});

test('mirror reservations have pixel-stable updates and token-owned disposal without changing cockpit readiness', () => {
  const first=bindCockpitKeepout('mirror-test');let changes=0,readinessChanges=0;
  const stop=subscribeCockpitKeepouts(()=>changes++),stopReadiness=useDriverCockpit.subscribe(()=>readinessChanges++);
  try {
    first.update({x:100,y:20,width:200,height:90,visible:true});
    const reserved=readCockpitKeepouts();assert.equal(changes,1);
    for(let i=1;i<=60;i++)first.update({x:100+i*.002,y:20+i*.002,width:200,height:90,visible:true});
    assert.equal(readCockpitKeepouts(),reserved);assert.equal(changes,1);
    const second=bindCockpitKeepout('mirror-test');
    try {
      second.update({x:300,y:40,width:150,height:80,visible:true});
      const replacement=readCockpitKeepouts();
      first.dispose();first.update({x:0,y:0,width:999,height:999,visible:true});
      assert.equal(readCockpitKeepouts(),replacement,'late cleanup/update cannot reclaim a replacement rig reservation');
      second.update({x:300,y:40,width:150,height:80,visible:false});
      assert.deepEqual(readCockpitKeepouts(),[]);
      const before=changes;second.update();assert.equal(changes,before);
    } finally {second.dispose();}
    assert.equal(readinessChanges,0,'physical keepout geometry never owns or rerenders the legacy HUD');
  } finally {first.dispose();stop();stopReadiness();}
});

test('compact Mission Log uses real edge gaps without hiding the mirror, racing gauges, console or driving controls', () => {
  const obstacle=(left,top,right,bottom)=>({left,top,right,bottom});
  const cases=[
    {name:'desktop',width:230,preferredLeft:1040,alternateLeft:10,top:8,bottom:708,contentHeight:44,
      blockers:[obstacle(1104,0,1280,40),obstacle(994,41,1280,178),obstacle(824,265,1102,353),
        obstacle(884,451,1015,512),obstacle(1062,631,1270,712)],expected:{left:1040,top:186}},
    {name:'landscape phone',width:230,preferredLeft:604,alternateLeft:10,top:8,bottom:378,contentHeight:44,
      blockers:[obstacle(678,0,844,28),obstacle(614,27,844,98),obstacle(520,143,672,191),
        obstacle(550,240,640,276),obstacle(694,324,834,382),obstacle(158,334,390,378)],expected:{left:10,top:8}},
    {name:'portrait phone',width:230,preferredLeft:150,alternateLeft:10,top:8,bottom:832,contentHeight:44,
      blockers:[obstacle(230,0,390,44),obstacle(150,477,380,521),obstacle(270,529,380,635),
        obstacle(206,756,380,830)],expected:{left:150,top:52}},
  ];
  for(const fixture of cases){
    const placed=placeNativeUtility(fixture);
    assert.equal(placed.left,fixture.expected.left,fixture.name);
    assert.equal(placed.top,fixture.expected.top,fixture.name);
    assert.ok(placed.available>=fixture.contentHeight,fixture.name);
    for(const rect of fixture.blockers){
      const intersects=placed.left+fixture.width>rect.left&&placed.left<rect.right&&
        placed.top+fixture.contentHeight>rect.top&&placed.top<rect.bottom;
      assert.equal(intersects,false,`${fixture.name}: protected physical surface remains visible`);
    }
  }
  const busy=cases[0],tall=placeNativeUtility({...busy,contentHeight:1000});
  assert.equal(tall.left,busy.preferredLeft);assert.equal(tall.top,186);
  assert.equal(tall.available,71,'larger optional content scrolls inside a measured gap instead of expanding over a gauge');
});

test('console ownership survives changing projection while only a sufficiently large face enables separate tabs', () => {
  const owner = bindDriverCockpit('driver', capabilities);
  try {
    const targets = projections();
    owner.update(true, targets);
    assert.equal(useDriverCockpit.getState().console, true);
    assert.equal(useDriverCockpit.getState().consoleReadout, false);
    targets.console = { x: 500, y: 400, width: 220, height: 200, visible: true };
    owner.update(true, targets);
    assert.equal(useDriverCockpit.getState().consoleReadout, false,
      'a 16% strip cannot host 44px tab targets within a 200px screen');
    targets.console.height = 300;
    owner.update(true, targets);
    assert.equal(useDriverCockpit.getState().consoleReadout, true);
    targets.console.visible = false;
    owner.update(true, targets);
    assert.equal(useDriverCockpit.getState().console, true, 'native console keeps navigation/radio ownership out of view');
    assert.equal(useDriverCockpit.getState().targets.console, false);
    assert.equal(useDriverCockpit.getState().consoleReadout, false);
  } finally { owner.dispose(); }
  assert.equal(useDriverCockpit.getState().console, false, 'leaving this rig restores ordinary HUD eligibility');
});

test('alternating projection visibility never alternates ownership and rectangle-only motion does not rerender React', () => {
  const source = { ...capabilities }, owner = bindDriverCockpit('driver', source);
  let notifications = 0;
  const release = useDriverCockpit.subscribe(() => notifications++);
  try {
    source.wheel = false;
    const targets = projections();
    owner.update(true, targets);
    for (let frame = 0; frame < 120; frame++) {
      for (const rect of Object.values(targets)) { rect.x = frame * 7; rect.y = frame * 3; rect.visible = frame % 2 === 0; }
      owner.update(true, targets);
      assert.deepEqual(replacements(), capabilities, 'prepared model capability is stable even across every other frame');
      assert.equal(useDriverCockpit.getState().targets.wheel, frame % 2 === 0);
    }
    const beforeMotion = notifications;
    for (let frame = 0; frame < 60; frame++) {
      for (const rect of Object.values(targets)) { rect.x += 3; rect.width += .5; }
      owner.update(true, targets);
    }
    assert.equal(notifications, beforeMotion, 'projection transforms bypass React when visibility has not changed');
    owner.update(false, targets);
    assert.deepEqual(replacements(), { wheel:false,instruments:false,stalks:false,console:false });
    owner.update(true, targets);
    assert.deepEqual(replacements(), capabilities);
  } finally { release(); owner.dispose(); }
});

test('missing prepared hardware permits fallback even if an approximate point projects on screen', () => {
  const owner = bindDriverCockpit('incomplete-car', { wheel:true,instruments:false,stalks:false,console:false });
  try {
    owner.update(true, projections());
    assert.deepEqual(replacements(), { wheel:true,instruments:false,stalks:false,console:false });
    owner.update(true, {});
    assert.equal(useDriverCockpit.getState().wheel, true);
    assert.equal(useDriverCockpit.getState().targets.wheel, false);
  } finally { owner.dispose(); }
});

test('late DOM targets use current projections and stale rig cleanup cannot claim a replacement', () => {
  const first = bindDriverCockpit('old-driver', capabilities);
  const element = { hidden: false, style: {} };
  try {
    first.update(true, projections());
    bindCockpitTarget('wheel', element);
    assert.equal(element.hidden, false);
    assert.equal(element.style.transform, 'translate3d(100px,200px,0)');
    assert.equal(element.style.width, '80px');
    const second = bindDriverCockpit('new-driver', capabilities);
    try {
      const targets = projections(); targets.wheel.x = 500;
      second.update(true, targets);
      first.dispose(); first.update(false, {});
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

const installedBrz = process.env.AVENSKY_BRZ_GLB ?? process.env.AVENSKY_BRZ_MODEL_PATH;
test('installed BRZ places every gauge face between the straight wheel rim and hub for the measured driver eyes',
  { skip: !installedBrz && 'Set AVENSKY_BRZ_GLB to inspect the original wheel and cluster meshes.' }, async t => {
    const { readFile } = await import('node:fs/promises');
    const { loadVehicleGeometry } = await import('../scripts/load-vehicle-geometry.mjs');
    const { applyCameraFraming } = await import('../src/components/camera/cameraPlacement.ts');
    const { brzDriverFrameX, starterDriverCameraPreset } = await import('../src/utils/starterDriverCamera.ts');
    const { brzWheelLift } = await import('../src/vehicles/cockpit/brzWheelFit.ts');
    const { scene } = await loadVehicleGeometry(new Uint8Array(await readFile(installedBrz)));
    const root = scene.getObjectByName('VEHICLE_ROOT');
    const cluster = root.getObjectByName('Mesh127__Color_A08_5_0');
    const parts = GARAGE_STATIONS.brz.steeringParts.map(name => root.getObjectByName(name));
    const originals = parts.map(p => p.matrix.clone());
    const steering = prepareBrzSteering(root);
    const preset = starterDriverCameraPreset('FIRST_PERSON', 'brz');
    const forward = new Vector3(...preset.targetOffset).sub(new Vector3(...preset.offset));
    const viewport = { width: 844, height: 390 };
    const camera = new PerspectiveCamera(75, viewport.width / viewport.height, .05, 100);
    applyCameraFraming(camera, brzDriverFrameX(camera.aspect, camera.fov));
    const project = mesh => {
      const { position } = mesh.geometry.attributes;
      return Array.from({ length: position.count }, (_, i) =>
        new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).project(camera));
    };
    // Project each *triangle*, including spokes and the rear of the hub.
    // Separate its footprint from the convex envelope of all 144 glass vertices.
    const separated = (a, b, c, face) => {
      const outside = (p, q, points) => {
        const dx = q.x - p.x, dy = q.y - p.y;
        const distance = v => (v.y - p.y) * dx - (v.x - p.x) * dy;
        const top = Math.max(distance(a), distance(b), distance(c));
        const bottom = Math.min(distance(a), distance(b), distance(c));
        return points.every(v => distance(v) > top) || points.every(v => distance(v) < bottom);
      };
      return outside(a, b, face) || outside(b, c, face) || outside(c, a, face) ||
        face.some((p, i) => outside(p, face[(i + 1) % face.length], face));
    };
    const overlap = face => {
      let count = 0;
      for (const mesh of parts) {
        const points = project(mesh), index = mesh.geometry.index;
        for (let i = 0; i < index.count; i += 3) {
          const a = points[index.getX(i)], b = points[index.getX(i + 1)], c = points[index.getX(i + 2)];
          if (!separated(a, b, c, face)) count++;
        }
      }
      return count;
    };
    for (const eye of [[.36, .978622002, -.105361969], [.36, .98806769, -.105361969], preset.offset, [.36, 1.050718452, -.084905965]]) {
      camera.position.copy(root.localToWorld(new Vector3(...eye)));
      camera.lookAt(root.localToWorld(new Vector3(...eye).add(forward)));
      camera.updateMatrixWorld(true);
      steering.update(0, 0); scene.updateMatrixWorld(true);
      const points = project(cluster).sort((a,b) => a.x - b.x || a.y - b.y);
      const chain = source => {
        const hull = [];
        for (const p of source) {
          while (hull.length > 1) {
            const a = hull.at(-2), b = hull.at(-1);
            if ((b.x - a.x) * (p.y - a.y) > (b.y - a.y) * (p.x - a.x)) break;
            hull.pop();
          }
          hull.push(p);
        }
        return hull.slice(0, -1);
      };
      const face = [...chain(points), ...chain(points.toReversed())];
      assert(face.length > 3 && face.every(p => Math.abs(p.x) < 1 && Math.abs(p.y) < 1));
      const stock = overlap(face);
      assert(stock > 0, 'the old rim blocks the real glass in this control');
      const lift = brzWheelLift(eye[1]);
      steering.update(0, lift); scene.updateMatrixWorld(true);
      const occluding = overlap(face);
      t.diagnostic('Eye y=' + eye[1] + ', lift=' + Math.round(lift * 1000) + 'mm, intersecting wheel triangles ' + stock + ' → ' + occluding);
      assert.equal(occluding, 0);
      const rect = projectCockpitWheel(root, camera, steering.center, steering.radius, viewport);
      assert(rect.visible);
      near((rect.x + rect.width / 2) / viewport.width, .23, 'touch rotation center at 23% of landscape width');
      const center = root.localToWorld(steering.center.clone()).project(camera);
      assert(face.every(point => point.y > center.y), 'the entire face is in the upper opening');
    }
    steering.dispose();
    scene.updateMatrixWorld(true);
    parts.forEach((part, i) => assert(part.matrix.equals(originals[i]), 'exit restores scale, pose and original steering pivot'));
  });
