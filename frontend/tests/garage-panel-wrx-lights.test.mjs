import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial } from "three";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { wrxRearLamps } from "../src/vehicles/tools/wrxRearLamps.ts";

function part(name, slot, count, indices) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(3 * count), 3));
  geometry.setIndex(new Array(indices).fill(0));
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ name: slot }));
  mesh.name = name;
  return mesh;
}

// Synthetic plates with disjoint faces and unused divider indices.
function panel(mesh, vertex, offset, ranges, [x, y, z, u, v, w]) {
  const { position } = mesh.geometry.attributes;
  position.setXYZ(vertex, x, y, z);
  position.setXYZ(vertex + 1, u, y, z);
  position.setXYZ(vertex + 2, u, v, w);
  for (const [a,b] of ranges) {
    for (let i = a; i < b; i++) mesh.geometry.index.setX(offset + i, vertex + i % 3);
  }
}

function primary(slot, count, indices, [x, u, y, v, z, w]) {
  const mesh = part("", slot, count, indices);
  const { position } = mesh.geometry.attributes;
  for (let i = 0; i < count; i++) position.setXYZ(i, x, y, z);
  panel(mesh, 0, 0, [[0,indices/2]], [x,y,z,.8*x,v,w]);
  panel(mesh, 3, 0, [[indices/2,indices]], [u,y,z,.8*u,v,w]);
  return mesh;
}

test("STI keeps both amber chambers separate from running, brake and reverse power", t => {
  const root = new Group(), world = new Group();
  world.add(root);
  world.position.set(12, 0, 32);
  world.rotation.y = .7;
  const insert = part("Back_Up_Lights001", "White Stained Glass.001", 511, 1920);
  root.add(insert, primary("Light Bulb", 140, 576, [-.7533,.7603,.7279,.7822,2.0404,2.0438]),
    primary("Bright Lights.001", 812, 3072, [-.6712,.6813,.9614,1.0973,-2.2257,-2.1454]));
  for (const [side, vertex, offset] of [[1,0,0],[-1,6,960]]) {
    const x = value => .00505 + side * value;
    panel(insert, vertex, offset, [[0,24],[912,936]], [x(.559),.995,-2.223,x(.640),1.056,-2.189]);
    panel(insert, vertex+3, offset, [[24,72],[120,192],[408,456],[864,912],[936,960]],
      [x(.452),.922,-2.254,x(.575),1.054,-2.206]);
  }
  const make = () => {
    const draw = prepareReviewLampDraw("review-wrx-sti-sti", root);
    assert.ok(draw);
    t.after(() => draw.dispose());
    return draw;
  };
  const draw = make(), other = make();
  const { lensRole, position, lampState, turnEdge } = draw.mesh.geometry.attributes;
  const rear = [...lensRole.array].map((r,i) => [r, Math.sign(position.getX(i)), turnEdge.getX(i)]);
  assert.deepEqual(new Set(rear.filter(([r]) => r > 4).map(([r,s]) => r*s)), new Set([6,-7,11,-11]));
  assert.ok(rear.every(([r,,edge]) => r !== 4 || !edge));
  const power = draw.mesh.material.uniforms.reversePower;
  draw.update(0,0,0,true);
  assert.ok(draw.mesh.visible);
  assert.deepEqual([...lampState.array], [0,0,0,0]);
  assert.equal(other.mesh.material.uniforms.reversePower.value, 0);
  draw.update(VehicleFlags.HEADLIGHTS | VehicleFlags.BLINKER_LEFT, SERVICE_BRAKE_LAMP, .2, true);
  assert.deepEqual([...lampState.array], [1,1,2,0]);
  assert.equal(power.value, 1);
  draw.update(VehicleFlags.BLINKER_RIGHT, 0, .7, false);
  assert.deepEqual([...lampState.array], [0,0,0,1]);
  assert.equal(power.value, 0);
  assert.equal(draw.mesh.visible, false);
  insert.geometry.index.setX(960, 511);
  const fallback = make();
  assert.ok(!fallback.mesh.geometry.attributes.lensRole.array.includes(11));
  fallback.update(0, SERVICE_BRAKE_LAMP);
  assert.ok(fallback.mesh.visible);
});

test("Spec C matches both upper sockets or skips the entire auxiliary circuit", () => {
  const root = new Group(), frame = new Matrix4(), id = "review-wrx-sti-spec-c";
  for (const side of [1,-1]) {
    const mesh = part("x0_light_rev_pod_b"+(side === 1 ? "l" : "r"), "mat_3", 135, 366);
    const x = value => .00402 + side * value;
    panel(mesh, 0, 0, [[138,225],[345,366]], [x(.493),.794,-2.069,x(.593),.862,-2.004]);
    panel(mesh, 3, 0, [[96,138],[225,273],[324,345]], [x(.592),.801,-2.035,x(.695),.874,-1.965]);
    root.add(mesh);
  }
  const fit = wrxRearLamps(id, root, frame);
  assert.equal(fit.faces.filter(i => fit.roles[i] === 11).length, 216);
  for (const r of [6,7]) assert.equal(fit.faces.filter(i => fit.roles[i] === r).length, 111);
  assert.equal(wrxRearLamps("other", root, frame), undefined);
  root.children[1].position.z = .01;
  root.updateMatrixWorld();
  assert.equal(wrxRearLamps(id, root, frame), undefined);
  root.children[1].visible = false;
  assert.equal(wrxRearLamps(id, root, frame), undefined);
});
