import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { readFile } from "node:fs/promises";
import { Bone, Matrix4, Skeleton, SkinnedMesh, BufferGeometry, Float32BufferAttribute, DoubleSide, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector3 } from "three";
import { createServer } from "vite";

let vite, prepareBrzSideMirrors, createRearCameraSurface, readSecondaryVehicleViews, readCockpitKeepouts;
before(async () => {
  vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: "custom", logLevel: "error" });
  ({ prepareBrzSideMirrors } = await vite.ssrLoadModule("/src/vehicles/cockpit/sideMirrors.ts"));
  ({ createRearCameraSurface } = await vite.ssrLoadModule("/src/vehicles/cockpit/rearViewMirror.ts"));
  ({ readSecondaryVehicleViews } = await vite.ssrLoadModule("/src/vehicles/drivers/secondaryVehicleViews.ts"));
  ({ readCockpitKeepouts } = await vite.ssrLoadModule("/src/vehicles/cockpit/cockpitKeepouts.ts"));
});
after(async () => { await vite?.close(); });

const size = { width: 844, height: 390 };
const eye = [.360000209, .988067689, -.105361969];

function fixture(t, root = new Group()) {
  const scene = new Scene(), view = new PerspectiveCamera(75, size.width / size.height, .05, 2000);
  scene.add(root);
  root.add(view);
  root.position.set(-57.2, .43, -270);
  root.rotation.set(.07, .21, -.11);
  view.position.fromArray(eye);
  view.quaternion.fromArray([-.0125103811, .9868804459, .1299252755, .0950257788]);
  scene.updateMatrixWorld(true);
  const rig = prepareBrzSideMirrors(root);
  const update = (elapsedSeconds, active = true, compact = true) => {
    scene.updateMatrixWorld(true);
    rig.update(view, { elapsedSeconds, active, compact, eye }, size);
  };
  t.after(() => {
    rig.dispose();
    root.traverse(o => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      for (const m of [o.material].flat()) m.dispose();
    });
  });
  return { scene, view, root, rig, update };
}

function face(name, x) {
  const mesh = new Mesh(new PlaneGeometry(.16, .12), new MeshStandardMaterial());
  mesh.rotation.y = Math.PI;
  mesh.position.set(x, .88, .28);
  mesh.name = name;
  return mesh;
}

test("side views follow glass visibility, restore the source and release their fleet and UI reservations", t => {
  const root = new Group().add(face("Mesh142_mirror_0", .918), face("Mesh154_mirror_0", -.912));
  const { rig, view, update } = fixture(t, root);
  for (const side of [rig.left, rig.right]) {
    view.lookAt(side.mirror.getWorldPosition(new Vector3()));
    update(1);
    assert.equal(side.mirror.visible, true);
    assert.equal(side.source.visible, false);
    assert.deepEqual(readSecondaryVehicleViews().map(v => [v.camera.name, v.width, v.height]), [[side.camera.name, 160, 120]]);
    assert.equal(readCockpitKeepouts().length, 1);
    update(1.1, true, false);
    assert.deepEqual(readSecondaryVehicleViews().map(v => [v.width, v.height]), [[256, 192]]);
    view.lookAt(root.localToWorld(new Vector3(.36, .9, -5)));
    update(1.2);
    assert.equal(side.mirror.visible, false);
    assert.equal(side.source.visible, true);
    assert.equal(readSecondaryVehicleViews().length, 0);
    assert.equal(readCockpitKeepouts().length, 0);
  }
  view.lookAt(rig.left.mirror.getWorldPosition(new Vector3()));
  update(2);
  update(2.1, false);
  assert.equal(readSecondaryVehicleViews().length, 0);
  update(2.2);
  const { mirror, camera, source } = rig.left;
  let released = 0;
  mirror.getRenderTarget().addEventListener("dispose", () => ++released);
  rig.dispose(); rig.dispose(); update(2.3);
  assert.equal(released, 1);
  assert.equal(camera.parent, null);
  assert.equal(mirror.parent, null);
  assert.equal(source.visible, true);
  assert.equal(readSecondaryVehicleViews().length, 0);
  assert.equal(readCockpitKeepouts().length, 0);
});

test("wide views keep center cadence, prime each exposed side and share subsequent side passes without recursion", t => {
  const root = new Group().add(face("Mesh142_mirror_0", .918), face("Mesh154_mirror_0", -.912), face("center", 0));
  const { rig, scene, view, update } = fixture(t, root);
  const rear = createRearCameraSurface(root.getObjectByName("center"), new PerspectiveCamera());
  t.after(() => rear.dispose());
  view.fov = 115;
  view.updateProjectionMatrix();
  view.lookAt(root.localToWorld(new Vector3(0, .9, 2)));
  const displays = [rear.mirror, rig.left.mirror, rig.right.mirror];
  const captures = [];
  let target = null, fail = false;
  const render = () => displays.forEach(m => m.onBeforeRender(renderer, scene, view));
  const renderer = {
    getRenderTarget: () => target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget: next => { target = next; }, xr: { enabled: true }, shadowMap: { autoUpdate: true },
    getScissorTest: () => false, setScissorTest() {}, getScissor() {}, getViewport() {}, setViewport() {}, setScissor() {},
    state: { buffers: { depth: { setMask() {} } } }, autoClear: true,
    render(_, camera) {
      const i = displays.findIndex(m => m.camera === camera);
      assert.equal(target, displays[i].getRenderTarget());
      assert.equal(displays[i].visible, false);
      captures.push(i);
      render(); // Nested displays cannot re-enter any of the three cameras.
      if (fail && i === 1) throw Error("capture interrupted");
    },
  };
  function frame(time) {
    update(time);
    rear.update({ active: true, compact: true, elapsedSeconds: time, eye });
    render();
    assert.equal(target, null);
  }
  frame(1);
  assert.deepEqual(captures, [0, 1, 2]);
  assert.equal(rig.left.mirror.getRenderTarget().width, 160);
  frame(1.05);
  assert.deepEqual(captures, [0, 1, 2, 0]);
  frame(1.10); frame(1.20);
  assert.deepEqual(captures.slice(4), [0, 1, 0, 2]);
  update(1.21, false);
  fail = true;
  assert.throws(() => frame(1.22), /capture interrupted/);
  assert.equal(target, null);
  assert.equal(rig.left.mirror.visible, true);
  assert.equal(renderer.xr.enabled, true);
  assert.equal(renderer.shadowMap.autoUpdate, true);
  fail = false;
  frame(1.22);
  assert.deepEqual(captures.slice(-2), [1, 2], "re-entering never waits on a stale throttle");
  for(let i=1;i<=12;i++) frame(1.22+i*.05);
  assert.deepEqual(displays.map(m=>m.getRenderTarget().width),[384,112,112]);
  for(let i=1;i<=60;i++) frame(1.82+i*.02);
  assert.deepEqual(displays.map(m=>m.getRenderTarget().width),[384,160,160]);
});

const brz = process.env.AVENSKY_BRZ_GLB;
test("installed BRZ keeps the parked view idle and looks down the correct adjacent lane on each swipe",
  { skip: !brz && "Set AVENSKY_BRZ_GLB to verify the authored mirror faces." }, async t => {
    const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
    const { scene } = await loadVehicleGeometry(new Uint8Array(await readFile(brz)));
    const { rig, view, root, update } = fixture(t, scene.getObjectByName("VEHICLE_ROOT"));
    update(0);
    assert.equal(readSecondaryVehicleViews().length, 0, "a sliver of curved glass cannot trigger a forward capture");
    for (const [sign, side] of [[1, rig.left], [-1, rig.right]]) {
      assert.equal(side.mirror.geometry.getAttribute("position").count, 42);
      assert.equal(Math.sign(side.camera.position.x), sign);
      view.lookAt(side.mirror.getWorldPosition(new Vector3()));
      update(1);
      assert.equal(readSecondaryVehicleViews().length, 1);
      assert.equal(readSecondaryVehicleViews()[0].camera, side.camera);
      const adjacent = root.localToWorld(new Vector3(sign * 3.6, .75, -10)).project(side.camera);
      const opposite = root.localToWorld(new Vector3(-sign * 3.6, .75, -10)).project(side.camera);
      assert(Math.abs(adjacent.x) < .15 && Math.abs(adjacent.y) < .25 && Math.abs(adjacent.z) < 1);
      assert(Math.abs(opposite.x) > 1);
    }
  });

test("side lens clips only separated triangles, preserves a crossing triangle, and leaves source buffers alone", async () => {
  const { BufferGeometry, Float32BufferAttribute } = await import("three");
  const { createSideCameraMask } = await import("../src/vehicles/cockpit/sideCameraBatches.ts");
  const root = new Group(), camera = new PerspectiveCamera(60, 1, .05, 20);
  const material = new MeshStandardMaterial(), geometry = new BufferGeometry();
  const points = new Float32BufferAttribute([
    -4, -1, -3, -4, 1, -3, -3, 0, -3,
    4, -1, -3, 4, 1, -3, 3, 0, -3,
  ], 3);
  geometry.setAttribute("position", points);
  const offscreen = Array.from({ length: 501 }, () => [0, 1, 2, 3, 4, 5]).flat();
  geometry.setIndex([...offscreen, 0, 1, 5]);
  const mesh = new Mesh(geometry, material), shared = mesh.clone();
  mesh.userData.staticVehicleParts = [{}];
  root.add(mesh, camera);
  root.updateMatrixWorld(true);
  let mask = createSideCameraMask(root, camera);
  try {
    mask.draw(() => assert.equal(mesh.geometry, geometry, "before preparation, use the whole car"));
    while (!mask.warm()) { /* advance virtual frames */ }
    let subset;
    assert.throws(() => mask.draw(() => {
      assert.equal(mesh.visible, true);
      assert.equal(shared.geometry, geometry);
      subset = mesh.geometry;
      assert.equal(subset.attributes.position, points);
      assert.deepEqual([...subset.index.array], [0, 1, 5]);
      throw Error("side interrupted");
    }), /side interrupted/);
    assert.equal(mesh.geometry, geometry);
    mask.draw(() => assert.equal(mesh.geometry, subset));
    camera.rotation.y = .72;
    root.updateMatrixWorld(true);
    mask.draw(() => assert.equal(mesh.geometry, geometry, "door moved"));
    camera.rotation.y = 0;
    root.updateMatrixWorld(true);
    for (const property of ["wireframe", "displacementMap"]) {
      material[property] = true;
      mask.draw(() => assert.equal(mesh.geometry, geometry));
      material[property] = false;
    }
    let released = 0;
    subset.addEventListener("dispose", () => {
      assert.equal(subset.attributes.position, undefined);
      released++;
    });
    geometry.setIndex(offscreen);
    mask.draw(() => assert.equal(mesh.geometry, geometry, "replacement index bypasses cached cuts"));
    mask.dispose();
    mask = createSideCameraMask(root, camera);
    while (!mask.warm()) { /* advance virtual frames */ }
    mask.draw(() => assert.equal(mesh.visible, false));
    assert.equal(released, 1);
    assert.equal(mesh.visible, true);
    geometry.attributes.position.setX(0, 0);
    points.needsUpdate = true;
    mask.draw(() => assert.equal(mesh.visible, true, "moved vertices are visible"));
    mesh.visible = false;
    mask.draw(() => assert.equal(mesh.visible, false));
    assert.equal(mesh.visible, false);
  } finally {
    mask.dispose(); material.dispose(); geometry.dispose();
  }
});

test("installed BRZ side masks agree with an independent clip check for every removed triangle on both sides",
  { skip: !brz && "Set AVENSKY_BRZ_GLB for side capture geometry." }, async t => {
    const { Vector4, Matrix4, Frustum } = await import("three");
    const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
    const { createSideCameraMask } = await import("../src/vehicles/cockpit/sideCameraBatches.ts");
    const { batchStaticVehicleMeshes } = await import("../src/vehicles/tools/staticVehicleBatches.ts");
    const { GARAGE_STATIONS } = await import("../src/game/preview/garageStations.ts");
    const { scene, animations } = await loadVehicleGeometry(new Uint8Array(await readFile(brz)));
    const { rig, root, update } = fixture(t, scene.getObjectByName("VEHICLE_ROOT"));
    const batches = batchStaticVehicleMeshes(root, {
      animations, protectedNames: [...GARAGE_STATIONS.brz.steeringParts, "Mesh117_black1_0"],
    });
    try {
      for (const { camera } of [rig.left, rig.right]) {
        update(0);
        const mask = createSideCameraMask(root, camera);
        while (!mask.warm()) { /* advance virtual frames */ }
        const source = root.children.filter(m => m.isMesh && m.visible).map(m => [m, m.geometry]);
        const point = new Vector4();
        try {
          for (const angle of [0, .9, -1.4]) {
            root.rotation.set(.12, angle, -.03);
            root.position.set(97 + angle, 18, -530);
            update(1);
            const vp = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            const frustum = new Frustum().setFromProjectionMatrix(vp);
            let draws = 0, removed = 0;
            mask.draw(() => {
              for (const [m, original] of source) {
                if (m.visible && m.geometry === original) continue;
                if (!frustum.intersectsObject(m)) continue;
                const kept = m.visible ? m.geometry.index.array : [];
                if (!kept.length) draws++;
                const { index, attributes: { position } } = original;
                const projection = vp.clone().multiply(m.matrixWorld);
                let cursor = 0;
                for (let i = 0; i < index.count; i += 3) {
                  if (kept[cursor] === index.getX(i) && kept[cursor + 1] === index.getX(i + 1) &&
                      kept[cursor + 2] === index.getX(i + 2)) { cursor += 3; continue; }
                  let outside = 15;
                  for (let j = i; j < i + 3; j++) {
                    const k = index.getX(j);
                    const { x, y, w } = point.set(position.getX(k), position.getY(k), position.getZ(k), 1).applyMatrix4(projection);
                    outside &= (x < -w ? 1 : 0) | (x > w ? 2 : 0) | (y < -w ? 4 : 0) | (y > w ? 8 : 0);
                  }
                  assert(outside, m.name);
                  removed++;
                }
                assert.equal(cursor, kept.length);
              }
            });
            if (!angle) t.diagnostic(camera.name + " removed " + draws + " vehicle draws, " + removed + " triangles");
            assert(draws >= 10 && removed > 65000);
            for (const [m, g] of source) { assert.equal(m.visible, true); assert.equal(m.geometry, g); }
          }
        } finally { mask.dispose(); }
      }
    } finally { batches.dispose(); }
  });

test('side mirror aim adjusts independently and restores the default angles', t=>{
  const root=new Group().add(face('Mesh142_mirror_0',.918),face('Mesh154_mirror_0',-.912));
  const {rig,view,update}=fixture(t,root);
  const left=rig.left.camera.quaternion.clone(), right=rig.right.camera.quaternion.clone();
  rig.update(view,{active:true,compact:true,elapsedSeconds:1,eye,profile:{leftMirrorYaw:8,leftMirrorPitch:-4}},size);
  assert.ok(rig.left.camera.quaternion.angleTo(left)>.1);
  assert.ok(rig.right.camera.quaternion.angleTo(right)<1e-6);
  update(2);
  assert.ok(rig.left.camera.quaternion.angleTo(left)<1e-6);
});

test("Camaro trim activates only the aimed pane and restores the original geometry", async () => {
  const { prepareCabinTrim } = await vite.ssrLoadModule("/src/vehicles/cockpit/cabinTrim.ts");
  const left = face("MIRROR_LEFT_GLASS", .87), right = face("MIRROR_RIGHT_GLASS", -.87);
  const root = new Group().add(left, right, face("REARVIEW_MIRROR", 0));
  const original = left.geometry;
  const rig = prepareCabinTrim(root, "camaro");
  assert.deepEqual([...rig.sides].sort(), ["center", "left", "right"]);
  rig.apply({ leftMirrorYaw: 8 });
  const eye = new PerspectiveCamera(55, 1.5, .01, 100);
  eye.position.set(0, .88, -1);
  eye.lookAt(left.position);
  rig.tick(1, true, eye);
  assert.equal(readSecondaryVehicleViews().length, 1);
  eye.lookAt(0, .88, -3);
  rig.tick(2, true, eye);
  assert.equal(readSecondaryVehicleViews().length, 0);
  eye.lookAt(left.position);
  rig.tick(3, true, eye);
  assert.equal(readSecondaryVehicleViews().length, 1);
  assert.ok(root.getObjectByName("driver-left-mirror-display"));
  assert.ok(!root.getObjectByName("driver-right-mirror-display"));
  rig.apply();
  assert.ok(!root.getObjectByName("driver-left-mirror-display"));
  rig.dispose();
  assert.equal(left.geometry, original);
});

test("factory angles give the local driver both glass feeds and hide them when leaving the seat", async () => {
  const { prepareCabinTrim } = await vite.ssrLoadModule("/src/vehicles/cockpit/cabinTrim.ts");
  const root=new Group(), left=face("MIRROR_LEFT_GLASS",.87), right=face("MIRROR_RIGHT_GLASS",-.87);
  root.add(left,right);
  const rig=prepareCabinTrim(root,"camaro");
  const eye=new PerspectiveCamera(55,1.5,.01,100);
  eye.position.set(0,.88,-1);
  const check=()=>{
    rig.tick(1,true,eye);
    return readSecondaryVehicleViews().map(view=>view.camera);
  };
  try {
    rig.apply(undefined,true);
    eye.lookAt(left.position);
    assert.equal(check().length,1);
    assert.ok(check()[0].rotation.y<0);
    eye.lookAt(right.position);
    assert.equal(check().length,1);
    assert.ok(check()[0].rotation.y>0);
    assert.equal(root.getObjectByName("driver-right-mirror-display").material.side,DoubleSide);
    right.visible=false;
    assert.equal(check().length,0);
    right.visible=true;
    right.position.x-=.12;
    assert.equal(check().length,0);
    right.position.x+=.12;
    assert.equal(check().length,1);
    rig.apply(undefined,false);
    assert.equal(check().length,0);
    assert.ok(!root.getObjectByName("driver-left-mirror-display"));
  } finally { rig.dispose(); }
});

test("fleet feeds use only surveyed triangles in chassis space and never duplicate a pane",async()=>{
  const { prepareCabinTrim }=await vite.ssrLoadModule("/src/vehicles/cockpit/cabinTrim.ts");
  const root=new Group(), holder=new Group();
  holder.scale.setScalar(.001);
  holder.rotation.y=Math.PI;
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute([
    -950,820,-310, -790,820,-310, -870,940,-310,
    950,820,-310, 790,820,-310, 870,940,-310,
    0,1300,0, -980,1300,-1000, 980,1300,1000,
  ],3));
  g.setIndex([0,1,2,3,4,5,6,7,8]);
  g.setAttribute("mirrorPane",new Float32BufferAttribute([1,1,1,1,1,1,0,0,0],1));
  const m=new MeshStandardMaterial({name:"trim"});
  m.userData.mirrorMask="vMirrorPane";
  holder.add(new Mesh(g,m),new Mesh(g,m),face("MIRROR_LEFT_GLASS",1));
  root.add(holder);
  const rig=prepareCabinTrim(root,"review-tacoma-baja",true);
  const eye=new PerspectiveCamera(55,1.5,.01,100);
  eye.position.set(0,.88,-1);
  try {
    assert.deepEqual(rig.sides.sort(),["left","right"]);
    rig.apply(undefined,true);
    assert.equal(root.children.filter(c=>c.isCamera).length,2);
    for(const side of ["left","right"]){
      const display=root.getObjectByName("driver-"+side+"-mirror-display");
      assert.equal(display.geometry.attributes.position.count,3);
      const position=display.getWorldPosition(new Vector3());
      assert.ok(Math.abs(position.x-(side==="left"?.87:-.87))<.001);
      eye.lookAt(position);
      rig.tick(1,true,eye);
      assert.equal(readSecondaryVehicleViews().length,1);
      assert.ok(display.visible);
    }
    holder.removeFromParent();
    rig.tick(1.3,true,eye);
    assert.equal(readSecondaryVehicleViews().length,0);
  } finally {rig.dispose();}
  assert.equal(root.children.length,0);
  assert.equal(holder.children[0].geometry,g);
  assert.equal(holder.children[0].material,m);
});

test("surveyed split truck mirrors share one proportional feed per side, never the whole oversized mount",async()=>{
  const { prepareCabinTrim }=await vite.ssrLoadModule("/src/vehicles/cockpit/cabinTrim.ts");
  function assembly(height,masked) {
    const g=new BufferGeometry();
    const points=[];
    for (const x of [-1.35,1.35]) {
      for (const y of [1.4,1.4+height-.19]) {
        points.push(x,y,0, x+.26,y,0, x+.26,y+.19,0);
      }
    }
    g.setAttribute("position",new Float32BufferAttribute(points,3));
    const m=new MeshStandardMaterial();
    if(masked) {
      m.userData.mirrorMask="vMirrorPane";
      g.setAttribute("mirrorPane",new Float32BufferAttribute(Array(12).fill(1),1));
    } else m.userData.mirrorFace=true;
    const frame=new Group().add(new Mesh(g,m));
    return {frame,rig:prepareCabinTrim(frame,"stage-tatra-815",true)};
  }
  for(const {rig} of [assembly(.67,false),assembly(1.1,true)]) {
    assert.deepEqual(rig.sides,[]);
    rig.dispose();
  }
  const {frame,rig}=assembly(.67,true);
  try {
    rig.apply(undefined,true);
    assert.equal(frame.children.filter(c=>c.isCamera).length,2);
    for(const side of ["left","right"]) {
      const panel=frame.getObjectByName("driver-"+side+"-mirror-display");
      assert.equal(panel.geometry.attributes.position.count,6);
      assert.ok(Math.abs(panel.camera.aspect-.26/.67)<.001);
      assert.ok(Math.abs(Math.tan(panel.camera.fov*Math.PI/360)*panel.camera.aspect-Math.tan(17*Math.PI/180)*4/3)<.001);
    }
  } finally { rig.dispose(); }
});

test("a skinned wrecker reads the bound cab in metres and rejects a flexible or detached pane",async()=>{
  const { prepareCabinTrim }=await vite.ssrLoadModule("/src/vehicles/cockpit/cabinTrim.ts");
  const root=new Group(), arm=new Group(), cab=new Bone();
  arm.scale.setScalar(.01);
  root.add(arm);
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute([
    1.33,1.21,.73, 1.14,1.21,.73, 1.14,1.57,.86,
    -1.33,1.21,.73, -1.14,1.21,.73, -1.14,1.57,.86,
  ],3));
  g.setAttribute("mirrorPane",new Float32BufferAttribute([1,1,1,1,1,1],1));
  g.setAttribute("skinIndex",new Float32BufferAttribute(new Float32Array(24),4));
  const weights=new Float32BufferAttribute(new Float32Array(24),4);
  for(let i=0;i<6;i++) weights.setX(i,1);
  g.setAttribute("skinWeight",weights);
  const m=new MeshStandardMaterial();
  m.userData.mirrorMask="vMirrorPane";
  const body=new SkinnedMesh(g,m);
  arm.add(body,cab);
  body.bind(new Skeleton([cab],[new Matrix4().makeScale(100,100,100)]),new Matrix4());
  root.updateMatrixWorld(true);
  const rig=prepareCabinTrim(root,"review-w09-wrecker",true);
  try {
    assert.deepEqual(rig.sides.sort(),["left","right"]);
    rig.apply(undefined,true);
    const right=root.getObjectByName("driver-right-mirror-display");
    const eye=new PerspectiveCamera(46,1.6,.03,150);
    const center=right.getWorldPosition(new Vector3());
    assert.ok(Math.abs(center.x+1.235)<.001);
    eye.position.set(0,center.y,-1);
    eye.lookAt(center);
    rig.tick(1,true,eye);
    assert.ok(right.visible);
    cab.position.y+=20;
    rig.tick(2,true,eye);
    assert.ok(!right.visible);
    cab.position.y=0;
    rig.tick(3,true,eye);
    assert.ok(right.visible);
    cab.removeFromParent();
    rig.tick(4,true,eye);
    assert.ok(!right.visible);
  } finally { rig.dispose(); }
  arm.add(cab);
  weights.setXY(1,.5,.5);
  const flex=prepareCabinTrim(root,"review-w09-wrecker",true);
  assert.deepEqual(flex.sides,[]);
  flex.dispose();
});

test("Electra mirror feeds follow the bars through full lock even when mounted mid-turn",async()=>{
  const { prepareCabinTrim }=await vite.ssrLoadModule("/src/vehicles/cockpit/cabinTrim.ts");
  const { fitVehicleMirrors }=await vite.ssrLoadModule("/src/vehicles/tools/vehicleMirrors.ts");
  const { cityElectra,sheriffElectra,touringElectra }=await vite.ssrLoadModule("/src/vehicles/electraFleet.ts");
  for(const id of [cityElectra,sheriffElectra,touringElectra]) {
    const frame=new Group(), steer=new Group();
    steer.name="STEER";
    steer.position.set(0,.337,.853);
    const axis=new Vector3(0,.89,-.45).normalize();
    steer.quaternion.setFromAxisAngle(axis,-.56);
    frame.add(steer);
    const g=new BufferGeometry(), vertices=[], indices=[];
    for (const sign of [-1,1]) {
      const offset=vertices.length/3;
      for(let n=0;n<16;n++) {
        const a=n*Math.PI/8;
        vertices.push(sign*(.462+.075*Math.cos(a)),.97+.049*Math.sin(a),-.64);
      }
      for(let n=0;n<18;n++) indices.push(offset,offset+1+n%14,offset+2+n%14);
    }
    g.setAttribute("position",new Float32BufferAttribute(vertices,3));
    g.attributes.position.setXYZ(0,-.51445293,.93501532,-.64434814);
    g.setIndex(indices);
    const original=new MeshStandardMaterial({name:"mirorglass__env_50_spec_"});
    const pane=new Mesh(g,original);
    steer.add(pane);
    const restore=fitVehicleMirrors(frame,id);
    assert.ok(pane.material.userData.mirrorFace);
    const rig=prepareCabinTrim(frame,id,true);
    try {
      assert.deepEqual(rig.sides.sort(),["left","right"]);
      rig.apply(undefined,true);
      const eye=new PerspectiveCamera(48,1.6,.02,100);
      eye.position.set(0,1.6,-.85);
      for(const angle of [-.56,0,.56]) {
        steer.quaternion.setFromAxisAngle(axis,angle);
        for(const side of ["left","right"]) {
          const panel=frame.getObjectByName("driver-"+side+"-mirror-display");
          assert.equal(panel.parent,steer);
          assert.equal(panel.geometry.attributes.position.count,54);
          eye.lookAt(panel.getWorldPosition(new Vector3()));
          rig.tick(2+angle,true,eye);
          assert.ok(panel.visible);
          assert.ok(panel.camera.getWorldDirection(new Vector3()).z<-.62);
        }
      }
      steer.removeFromParent();
      rig.tick(4,true,eye);
      assert.equal(readSecondaryVehicleViews().length,0);
    } finally { rig.dispose();restore(); }
    assert.equal(pane.material,original);
    assert.equal(steer.children.length,1);
    g.attributes.position.setX(0,-.5);
    assert.equal(fitVehicleMirrors(frame.add(steer),id),undefined);
  }
});

test("a narrow ZX-6R fairing has two fixed camera panes and no center mirror",async()=>{
  const { prepareCabinTrim }=await vite.ssrLoadModule("/src/vehicles/cockpit/cabinTrim.ts");
  const root=new Group(), g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute([
    -.44,1,.52, -.32,1,.52, -.4,1.08,.52,
     .44,1,.52,  .32,1,.52,  .4,1.08,.52,
  ],3));
  g.setAttribute("mirrorPane",new Float32BufferAttribute([1,1,1,1,1,1],1));
  const m=new MeshStandardMaterial();
  m.userData.mirrorMask="vMirrorPane";
  root.add(new Mesh(g,m));
  const rig=prepareCabinTrim(root,"review-kawasaki-ninja-zx-6r",true);
  try {
    rig.apply(undefined,true);
    assert.deepEqual(rig.sides.sort(),["left","right"]);
    assert.equal(root.children.filter(c=>c.isCamera).length,2);
  } finally {rig.dispose();}
});
