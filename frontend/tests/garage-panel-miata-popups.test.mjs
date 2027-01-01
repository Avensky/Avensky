import { trialPlateMounts } from "../src/vehicles/cosmetics/trialPlateFit.ts";
import { Vector2 } from "three";
import { fitFleetPopups } from "../src/vehicles/tools/fleetPopups.ts";
import { garageWink, popupBeamPower } from "../src/vehicles/tools/popupWink.ts";
import { PlayerFlags, VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { fitMiataPopups } from "../src/vehicles/tools/miataPopups.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";

// Stand-ins for the prepared draw layout. An out-of-bounds point represents
// the stationary chassis, hood and rear window in each shared index buffer.
function fixture() {
  const root = new Group(), parent = new Group();
  parent.position.set(.1, 0, .2);
  root.add(parent);
  const make = (name, count, size, cut, first, start, end, x, y, z) => {
    const g = new BufferGeometry();
    const p = new BufferAttribute(new Float32Array(count * 3), 3);
    p.setXYZ(0, x - .1, y, z - .2);
    p.setXYZ(first, -x - .1, y, z - .2);
    p.setXYZ(1, 0, .92, -1.3);
    const ids = new Uint16Array(size).fill(1);
    ids.fill(0, 0, cut * 3);
    ids.fill(first, start * 3, end * 3);
    g.setAttribute("position", p);
    g.setIndex(new BufferAttribute(ids, 1));
    const m = new Mesh(g, new MeshStandardMaterial({ name }));
    m.name = "RLA_miata_headlight_R_popup" + name;
    parent.add(m);
    return m;
  };
  make("_RRpbrMatteBlack_0", 50073, 135483, 14376, 22777, 21192, 35570, -.591964, .670076, 1.636674);
  make("_RLA_Mat_Dark_Steel_v10_0", 3586, 7920, 440, 352, 440, 880, -.581908, .670644, 1.622385);
  const halo = make("_RLA_miata_halo_L_0", 6144, 6144, 1024, 3072, 1024, 2048, -.541053, .621619, 1.632500);
  make("_RLA_miata_highbeam_halo_0", 39876, 159744, 26624, 19929, 26624, 53248, -.512436, .700426, 1.622273);
  const glass = make("_RLA_miata_glass_0", 8650, 49788, 7936, 4553, 7936, 15872, -.555481, .642841, 1.643367);
  const lid = make("001_RRpbrPaintPrimary_0", 26070, 107007, 186, 14057, 20196, 20382, -.619838, .739450, 1.577836);
  const window = new MeshStandardMaterial();
  window.userData.cabinWindow = true;
  const lens = new MeshStandardMaterial();
  lens.userData.opticalCover = true;
  glass.material = [lens, window];
  glass.geometry.addGroup(0, 47616, 0);
  glass.geometry.addGroup(47616, 2172, 1);
  return { root, parent, halo, glass, lid, window, lens };
}

test("MX-5 raised trunk mark detaches only when its isolated steel island and recess match", () => {
  for (const intact of [true,false]) {
    const {root,parent} = fixture();
    const steel = parent.children[1], source = steel.geometry;
    const positions = source.attributes.position;
    // The fixture parent adds 10 cm in X and 20 cm in Z.
    positions.setXYZ(864,-.43727,.51803,-2.11339);
    positions.setXYZ(1577,-.32820,.54067,-2.08909);
    source.index.array.fill(864,3030,3815);
    source.index.setX(3815,1577);
    if (!intact) source.index.setX(3816,1577);
    const fit = fitMiataPopups(root);
    assert.equal(steel.geometry.index.count, intact ? 4494 : 5280);
    assert.equal(steel.geometry.index.array.includes(864), !intact);
    for (const side of ["left","right"]) {
      assert.equal(root.getObjectByName("miata-headlight-"+side).children[1].geometry.index.count,1320);
    }
    fit.dispose();
    assert.equal(steel.geometry, source);
    assert.equal(source.index.getX(3030),864);
  }
});

test("MX-5 plate follows its measured recess with the headlight panels attached or separated", () => {
  for (const id of ["review-miata-mx5-base", "review-miata-mx5-mx5"]) {
    const {root, lid} = fixture();
    assert.deepEqual(trialPlateMounts(fixture().root,id), []);
    const panel = lid.geometry, p = panel.attributes.position;
    for (let i=0; i<4; i++) {
      const dy = i < 2 ? -.085 : .085;
      p.setXYZ(10+i, -.10365+(i%2 ? .16 : -.16), .58+dy, -2.051+.176*dy);
    }
    panel.index.array.set([10,11,12,12,11,13],600);
    root.scale.setScalar(0);
    const before = trialPlateMounts(root,id);
    assert.equal(before.length,1);
    assert.equal(before[0].host,lid);
    const {x,y,z,width,height,slope} = before[0].face;
    assert.deepEqual([x,y,width,height],[-3.65,580,300,148]);
    assert.ok(Math.abs(z+1852.5)<.1 && Math.abs(slope-.176)<.001);
    const fit = fitMiataPopups(root);
    fit.set(.25,.75);
    assert.deepEqual(trialPlateMounts(root,id)[0].face, before[0].face);
    fit.dispose();
    lid.position.y += .1;
    assert.deepEqual(trialPlateMounts(root,id),[]);
  }
});

test("Miata pop-ups reject changed partitions and unsplit glass before modifying any draw", () => {
  assert.equal(fitMiataPopups(new Group()), undefined);
  for (const edit of [
    ({ lid }) => lid.geometry.index.setX(80, 1),
    ({ glass }) => glass.geometry.clearGroups(),
    ({ halo }) => halo.removeFromParent(),
    ({ parent }) => { parent.position.y += .01; },
  ]) {
    const car = fixture();
    edit(car);
    const original = car.parent.children.map(m => m.geometry);
    assert.equal(fitMiataPopups(car.root), undefined);
    assert.equal(car.root.children.length, 1);
    car.parent.children.forEach((m, i) => assert.equal(m.geometry, original[i]));
  }
});

test("Miata pods wink separately under transformed parents and preserve paint, tint and sibling instances", () => {
  const { root, parent, halo, glass, lid, window, lens } = fixture();
  const other = root.clone(true);
  const originals = parent.children.map(m => [m.geometry, m.material, m.layers.mask]);
  root.position.set(7, 4, -3);
  root.rotation.y = .63;
  root.scale.setScalar(.8);
  const fit = fitMiataPopups(root);
  assert.ok(fit);
  assert.equal(fitMiataPopups(root), undefined);
  const left = root.getObjectByName("miata-headlight-left"), right = root.getObjectByName("miata-headlight-right");
  const point = pod => {
    const m = pod.children[2], g = m.geometry;
    return root.worldToLocal(m.localToWorld(new Vector3().fromBufferAttribute(g.attributes.position, g.index.getX(0))));
  };
  const upL = point(left), upR = point(right);
  assert.ok(upL.x > .5 && upR.x < -.5 && Math.abs(upR.z - 1.6325) < .00001);
  for (const [l, r] of [[0,1],[1,0],[.5,.5],[0,0],[1,1]]) {
    fit.set(l, r);
    for (const [pod, lift, up] of [[left,l,upL], [right,r,upR]]) {
      const now = point(pod);
      assert.ok(Math.abs(now.x - up.x) < .00001);
      if (lift === 1) assert.ok(now.distanceTo(up) < .00001);
      else assert.ok(now.y < up.y - .08);
      assert.equal(pod.children[4].material, lens);
      assert.equal(pod.children[2].material.emissiveIntensity, 0);
    }
  }
  assert.equal(halo.layers.mask, 0);
  assert.equal(halo.material.emissiveIntensity, 1);
  assert.equal(glass.geometry.index.count, 2172);
  assert.equal(glass.material[glass.geometry.groups[0].materialIndex], window);
  assert.ok(glass.geometry.index.array.every(i => i === 1));
  const unpaint = applyTrialPaint(root, "review-miata-mx5-base", { color: "#246acf", finish: "Metallic" });
  for (const pod of [left,right]) assert.equal(pod.children[5].material, lid.material);
  assert.equal(lid.material.color.getHexString(), "246acf");
  unpaint();
  const check = meshes => meshes.forEach((m, i) => {
    const [geometry, material, mask] = originals[i];
    assert.equal(m.geometry, geometry);
    assert.equal(m.layers.mask, mask);
    if (Array.isArray(material)) material.forEach((v, j) => assert.equal(m.material[j], v));
    else assert.equal(m.material, material);
  });
  check(other.children[0].children);
  let disposed = 0;
  for (const pivot of [left,right]) for (const m of pivot.children) m.geometry.addEventListener("dispose", () => disposed++);
  fit.dispose();
  fit.dispose();
  assert.equal(disposed, 12);
  assert.equal(root.children.length, 1);
  check(parent.children);
});

test("MX-5 garage and road winks gate each halo and projected beam independently", () => {
  const { root } = fixture(), faces = new Vector2();
  const model = "review-miata-mx5-base", low = VehicleFlags.HEADLIGHTS;
  let frames = 0;
  const garage = fitFleetPopups(model, root, () => frames++);
  garageWink(model)("right");
  assert.equal(frames, 1);
  for (let i = 0; i < 5; i++) garage.step(.05, low, 0, 0, faces);
  assert.deepEqual(faces.toArray(), [1, 0]);
  for (let i = 0; i < 12; i++) garage.step(.05, low, 0, 0, faces);
  assert.deepEqual(faces.toArray(), [1, 1]);
  garage.dispose();
  assert.equal(garageWink(model), undefined);
  const road = fitFleetPopups("review-miata-mx5-mx5", root, "driver");
  const power = x => popupBeamPower("driver", "review-miata-mx5-mx5", x);
  for (const flag of [PlayerFlags.HONK, 0, PlayerFlags.HONK, 0, 0, 0, 0]) road.step(.05, 0, 8, flag, faces);
  assert.deepEqual(faces.toArray(), [0, 1]);
  assert.deepEqual([power(1), power(-1)], [0, 1]);
  assert.equal(popupBeamPower("driver", model, 1), 1);
  for (let i = 0; i < 14; i++) road.step(.05, 0, 0, 0, faces);
  assert.deepEqual([power(1), power(-1)], [0, 0]);
  road.dispose();
  assert.deepEqual([power(1), power(-1)], [1, 1]);
});
