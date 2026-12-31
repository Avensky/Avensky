import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3 } from "three";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { auditReviewLamps, measureReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";

const jeep = "review-wrangler-rubicon-4xe-2024";
const wrx = "review-wrx-sti-spec-c";
const invalid = { ok: false, headlights: 0, brakes: 0 };

// Synthetic triangles exercise the primitive contracts without a model file.
function pane(name, count, left, right, bottom, top, back, front, indexed = false) {
  const xyz = [];
  for (let i = 0; i < count; i++) {
    const side = left * right < 0 && i % 6 >= 3;
    const x = side ? right : left;
    const inner = left * right > 0 ? right : x * .93;
    xyz.push(i % 3 === 1 ? inner : x, i % 3 === 2 ? top : bottom, i % 3 === 2 ? back : front);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  if (indexed) geometry.setIndex(Array.from({ length: 192 }, (_, i) => i % 3));
  return new Mesh(geometry, new MeshBasicMaterial({ name }));
}

function paired() {
  const model = new Group(), parts = new Group();
  parts.scale.setScalar(.01);
  parts.add(pane("projector_lamp", 1320, -51.1, 51.1, 97.6, 102.4, 189.5, 191.1),
    pane("red_ridges_tex", 1176, -81.4, 81.4, 95.1, 113.7, -221.5, -219.7));
  model.add(parts);
  return { model, front: parts.children[0], rear: parts.children[1] };
}

test("review lenses weld paired exports once in the shell frame and leave cached meshes intact", () => {
  const { model, front } = paired();
  const parent = new Group();
  parent.position.set(45, -10, 50);
  parent.rotation.y = .61;
  parent.add(model);
  assert.deepEqual(auditReviewLamps(jeep, model), { ok: true, headlights: 440, brakes: 392 });
  const { geometry } = measureReviewLamps(jeep, model);
  assert.equal(geometry.getAttribute("position").count, 12);
  assert.deepEqual([...geometry.getAttribute("lensRole").array], [1,1,1,1,1,1,4,4,4,4,4,4]);
  assert.equal(geometry.index.count, 1320 + 1176);
  assert.ok(Math.abs(geometry.getAttribute("position").getZ(0) - 1.911) < .0001);
  geometry.dispose();
  assert.equal(front.geometry.index, null);
  assert.equal(front.geometry.getAttribute("position").count, 1320);
  assert.equal(front.geometry.getAttribute("lensRole"), undefined);
});

test("review lenses reject unrelated cars, incomplete pairs, duplicate slots and crossed triangles", () => {
  const { model, front, rear } = paired();
  assert.equal(auditReviewLamps("constructor", model), null);
  assert.equal(auditReviewLamps("review-another-jeep", model), null);
  assert.deepEqual(auditReviewLamps(wrx, model), invalid);
  rear.visible = false;
  assert.deepEqual(auditReviewLamps(jeep, model), invalid);
  rear.visible = true;
  const copy = front.clone();
  front.parent.add(copy);
  assert.deepEqual(auditReviewLamps(jeep, model), invalid);
  copy.removeFromParent();
  front.position.y += 10;
  assert.deepEqual(auditReviewLamps(jeep, model), invalid);
  front.position.y -= 10;
  front.geometry.getAttribute("position").setX(0, 51.1);
  assert.deepEqual(auditReviewLamps(jeep, model), invalid);
});

test("Spec C fits only indexed light glass in the two front recesses", () => {
  const model = new Group();
  const left = pane("mat_9", 46, -.734, -.402, .564, .746, 1.733, 2.052, true);
  const right = pane("mat_9", 46, .410, .742, .564, .746, 1.733, 2.052, true);
  model.add(left, right, pane("mat_9", 211, .421, .779, .656, .902, -2.088, -1.858));
  assert.deepEqual(auditReviewLamps(wrx, model), { ok: true, headlights: 128, brakes: 0 });
  right.material.name = "mat_4";
  assert.deepEqual(auditReviewLamps(wrx, model), invalid);
  right.material.name = "mat_9";
  left.geometry.index.setX(2, 46);
  assert.deepEqual(auditReviewLamps(wrx, model), invalid);
});

const sport = "review-wrangler-sport-s-1941-2025";

function sportModel() {
  const model = new Group(), xyz = [];
  // Synthetic fans with independent counts. Keep the first and last groups
  // outside the center pair so a fixed prefix cannot pass the test.
  function fan(side, triangles, vertices, inner, outer, bottom, top, rear, front) {
    for (let i = 0; i < triangles; i++) {
      const x = inner + (outer - inner) * ((i % (vertices - 2)) / (vertices - 3));
      xyz.push(side * inner, bottom, rear, side * outer, bottom, rear, side * x, top, front);
    }
  }
  fan(-1, 419, 230, .705, .918, .856, .920, 1.557, 1.710);
  for (const sign of [-1, 1]) fan(sign, 512, 273, .382, .579, .878, 1.075, 1.602, 1.652);
  fan(1, 419, 230, .705, .918, .856, .920, 1.557, 1.710);
  const cover = new BufferGeometry();
  const position = new Float32BufferAttribute(xyz, 3);
  cover.setAttribute("position", position);
  model.add(new Mesh(cover, new MeshBasicMaterial({ name: "Outer_glass" })),
    pane("Red_Glass", 1332, -.816, .815, .925, 1.062, -1.929, -1.814));
  return { model, position };
}

test("Sport S projectors include both round lenses and exclude both fender indicators", () => {
  const { model, position } = sportModel();
  assert.deepEqual(auditReviewLamps(sport, model), { ok: true, headlights: 1024, brakes: 444 });
  const { geometry } = measureReviewLamps(sport, model);
  const xyz = geometry.getAttribute("position"), roles = geometry.getAttribute("lensRole");
  let left = 0, right = 0;
  for (let i = 0; i < xyz.count; i++) {
    if (roles.getX(i) !== 1) continue;
    assert.ok(Math.abs(xyz.getX(i)) < .58);
    if (xyz.getX(i) < 0) left++; else right++;
  }
  assert.deepEqual([left, right], [273, 273]);
  geometry.dispose();
  assert.equal(position.count, 5586);
});

test("Sport S rejects a joined cover, shifted projector or changed fender geometry", () => {
  const firstLens = 419 * 3;
  for (const [index, x] of [[firstLens, -.705], [firstLens, -.34], [2, -.804]]) {
    const { model, position } = sportModel();
    position.setX(index, x);
    assert.deepEqual(auditReviewLamps(sport, model), invalid);
  }
});

test("E46 selects measured lens extents without the inserts or inner rear panel", () => {
  const id = "review-bmw-m3-e46-m2-motoring", model = new Group();
  const glass = "b:M_LightGlassNormal_OuterClear_Low1", red = "b:M_LightGlass_Red_Low1";
  for (const sign of [-1, 1]) {
    const front = pane(glass, sign < 0 ? 310 : 311, sign * .3205, sign * .7725, .5197, .6471, 1.7468, 2.0175);
    const rear = pane(red, 74, sign * .4757, sign * .7412, .5965, .723, -2.2612, -2.0573);
    front.geometry.setIndex(Array.from({ length: 1125 }, (_, i) => i % 3));
    rear.geometry.setIndex(Array.from({ length: 249 }, (_, i) => i % 3));
    model.add(front, rear, pane(glass, 88, sign * .425, sign * .605, .557, .623, 1.856, 1.895));
  }
  model.add(pane(red, 46, -.508, .508, .596, .672, -2.274, -2.244));
  assert.deepEqual(auditReviewLamps(id, model), { ok: true, headlights: 750, brakes: 166 });
  model.children[0].position.y -= .01;
  assert.deepEqual(auditReviewLamps(id, model), invalid);
});

test("Sport S applies clear glass only to both round covers without changing the lamp draw", () => {
  const { model, position } = sportModel();
  const [front, rear] = model.children, glass = new MeshStandardMaterial({
    name: "Outer_glass", transparent: true, opacity: .3, depthWrite: false, roughness: 0,
  });
  front.material.dispose();
  front.material = glass;
  const geometry = front.geometry, tail = rear.material;
  // Centimetres inside a transformed showroom rig, mirroring the imported hierarchy.
  front.geometry.scale(100, 100, 100);
  front.scale.setScalar(.01);
  const stand = new Group();
  stand.scale.setScalar(3);
  stand.position.x = 7;
  stand.add(model);
  let disposed = 0;
  const release = prepareTrialSurfaces(sport, model);
  try {
    assert.notEqual(front.material, glass);
    assert.equal(front.material.opacity, .3);
    assert.equal(front.geometry, geometry);
    assert.equal(rear.material, tail);
    front.material.addEventListener("dispose", () => disposed++);
    const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <lights_physical_fragment>" };
    front.material.onBeforeCompile(shader, {});
    assert.ok(shader.vertexShader.includes("sportFrame * vec4(position, 1.0)"));
    assert.ok(shader.fragmentShader.includes("if (abs(sportX) <= 0.64)"));
    assert.ok(shader.fragmentShader.includes("vec4(sportClear, 0.14)"));
    assert.ok(shader.fragmentShader.includes("roughnessFactor = 0.09"));
    const p = new Vector3();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(shader.uniforms.sportFrame.value);
      assert.equal(Math.abs(p.x) <= .64, i >= 419 * 3 && i < (419 + 1024) * 3);
    }
    assert.deepEqual(auditReviewLamps(sport, model), { ok: true, headlights: 1024, brakes: 444 });
  } finally { release(); }
  assert.equal(front.material, glass);
  assert.equal(disposed, 1);
  function unchanged(id) {
    const undo = prepareTrialSurfaces(id, model);
    try { assert.equal(front.material, glass); } finally { undo(); }
  }
  unchanged(jeep);
  glass.color.set(0xff9010);
  unchanged(sport);
  glass.color.set(0xffffff);
  position.setX(0, -30);
  unchanged(sport);
  geometry.dispose(); rear.geometry.dispose(); glass.dispose(); tail.dispose();
});

const palomar = "review-bmw-m3-e46-gtr-2005";

// Stand-in triangles span each measured cell. The rest of the atlas is
// intentionally empty to catch accidental use of the trim or reflectors.
function palomarFixture() {
  const model = new Group();
  function atlas(vertices, indices) {
    const g = new BufferGeometry(), p = new Float32BufferAttribute(vertices * 3, 3);
    g.setAttribute("position", p).setIndex(new Array(indices).fill(0));
    model.add(new Mesh(g, new MeshStandardMaterial({ name: "m:MAT_Lights_014" })));
    let first = 0;
    return (a, b, count, x, y, z, u, v, w) => {
      for (const start of [a, b]) {
        if (start === null) continue;
        const side = start === a ? 1 : -1;
        p.setXYZ(first, side*x, y, z);
        p.setXYZ(first+1, side*u, y, w);
        p.setXYZ(first+2, side*u, v, w);
        for (let i = 0; i < count*3; i++) g.index.setX(start+i, first+i%3);
        first += 3;
      }
    };
  }
  const front = atlas(3216, 9492), rear = atlas(1286, 3894), center = atlas(10, 18);
  front(9312,9402,30, .546,.565,1.868, .608,.627,1.879);
  front(8874,9030,52, .371,.526,1.857, .502,.644,1.878);
  front(5112,5316,68, .627,.525,1.758, .777,.652,1.926);
  front(1284,3210,14, .862,.487,.816, .864,.507,.925);
  rear(2226,2613,40, .393,.732,-2.279, .499,.774,-2.246);
  rear(3264,3459,65, .552,.786,-2.234, .681,.849,-2.196);
  rear(2346,2733,50, .377,.669,-2.289, .482,.730,-2.259);
  rear(3654,3774,40, .548,.680,-2.207, .676,.784,-2.195);
  center(0,null,6, -.158,1.231,-1.275, .158,1.254,-1.275);
  return model;
}

test("Palomar separates projectors, repeaters, red stops and white reverse cells", () => {
  const model = palomarFixture(), stand = new Group();
  stand.add(model);
  stand.position.set(7,1,-3);
  stand.rotation.y = .75;
  assert.deepEqual(auditReviewLamps(palomar, model), { ok:true, headlights:164, brakes:186 });
  const draw = prepareReviewLampDraw(palomar, model);
  const {geometry, material} = draw.mesh;
  const {position, lensRole, turnEdge, lampState} = geometry.attributes;
  const counts = {};
  for (let i=0; i<geometry.index.count; i+=3) {
    const v = geometry.index.getX(i), role = lensRole.getX(v);
    counts[role] = (counts[role] ?? 0) + 1;
    if (role === 6 || role === 7) assert.equal(position.getX(v)>0, role === 6);
  }
  assert.deepEqual(counts, {1:60, 4:180, 5:6, 6:147, 7:147, 11:80, 12:104});
  assert.ok(turnEdge.array.every(n => n === 0));
  draw.update(VehicleFlags.BLINKER_LEFT, SERVICE_BRAKE_LAMP, 0, true);
  assert.deepEqual([...lampState.array], [0,1,2,0]);
  assert.equal(material.uniforms.reversePower.value, 1);
  draw.update(VehicleFlags.BLINKER_LEFT, SERVICE_BRAKE_LAMP, .7, false);
  assert.deepEqual([...lampState.array], [0,1,1,0]);
  assert.equal(material.uniforms.reversePower.value, 0);
  draw.update(VehicleFlags.HAZARDS, 8);
  assert.deepEqual([...lampState.array], [2,0,2,2]);
  draw.update(0,0,0,true);
  assert.ok(draw.mesh.visible);
  draw.update(0,0);
  assert.equal(draw.mesh.visible, false);
  draw.dispose();
  const [front, rear, strip] = model.children;
  strip.geometry.attributes.position.setY(0, NaN);
  const fitted = measureReviewLamps(palomar,model);
  assert.equal(fitted.brakes,180);
  assert.ok(fitted.geometry.attributes.position.array.every(Number.isFinite));
  fitted.geometry.dispose();
  rear.position.x = .01;
  assert.deepEqual(auditReviewLamps(palomar,model),invalid);
  assert.equal(prepareReviewLampDraw(palomar,model),undefined);
  rear.position.x = 0;
  model.add(front.clone());
  assert.deepEqual(auditReviewLamps(palomar,model),invalid);
});

test("Palomar rear clear panes ignore tint and restore the original shared mesh", () => {
  const root = new Group(), glass = new MeshStandardMaterial({ name:"m:MAT_Glass_013", transparent:true });
  const g = new BufferGeometry(), p = new Float32BufferAttribute(426*3,3);
  p.setY(1,-2);
  g.setAttribute("position",p).setIndex(Array.from({length:1452}, (_,i) =>
    Number(i<138 || (i>=450 && i<600) || (i>=990 && i<1122))));
  const shared = new Mesh(g,glass);
  root.add(shared);
  const undo = prepareTrialSurfaces(palomar,root);
  const [window,lens] = shared.material;
  assert.ok(window.userData.cabinWindow && lens.userData.opticalCover && !lens.userData.cabinWindow);
  assert.deepEqual(shared.geometry.groups.map(group=>group.count),[1032,420]);
  assert.ok(shared.geometry.index.array.every((v,i)=>v===Number(i>=1032)));
  window.opacity=.85;
  assert.ok(lens.opacity<.2);
  undo();
  assert.equal(shared.geometry,g);
  assert.equal(shared.material,glass);
  p.setY(1,0);
  const reset = prepareTrialSurfaces(palomar,root);
  assert.equal(shared.geometry,g);
  reset();
});
