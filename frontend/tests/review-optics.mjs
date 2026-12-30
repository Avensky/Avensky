import { measureReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, DoubleSide, FrontSide, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

function piece(name, material, vertices, indices) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices * 3), 3));
  geometry.setIndex(Array(indices).fill(0));
  return Object.assign(new Mesh(geometry, material), { name });
}

test("Wrangler lamp glass stays separate from window tint and restores the original slot", () => {
  const root = new Group(), glass = new MeshStandardMaterial({ name: "univ-glass" });
  const window = piece("windshield", glass, 390, 1356), light = piece("headlight", glass, 22, 60);
  const other = piece("unknown", glass, 22, 63);
  root.add(window, light, other);
  const restore = prepareTrialSurfaces("review-wrangler-adventure-rubicon", root);
  assert.ok(window.material.userData.cabinWindow);
  assert.equal(other.material, window.material);
  assert.ok(light.material.userData.opticalCover);
  assert.equal(light.material.userData.cabinWindow, undefined);
  assert.equal(light.material.opacity, .14);
  assert.equal(light.material.depthWrite, false);
  assert.equal(glass.opacity, 1);
  restore();
  for (const mesh of root.children) assert.equal(mesh.material, glass);
});

test("only measured WRX inserts lose baked emission, including across repeated use", () => {
  const root = new Group(), glow = new MeshStandardMaterial({ name: "Light Bulb", emissiveIntensity: 60 });
  const bulb = piece("projectors", glow, 140, 576), spare = piece("other", glow, 140, 579);
  const lights = new MeshStandardMaterial({ name: "Small Lights", emissive: 0xffffff, emissiveIntensity: 35 });
  const leds = piece("inner", lights, 580, 3360), other = piece("different", lights, 580, 3357);
  const side = piece("marker", new MeshStandardMaterial({ name: "Side Light", emissiveIntensity: 5 }), 576, 864);
  root.add(bulb, spare, leds, other, side);
  for (let i = 0; i < 2; i++) {
    const restore = prepareTrialSurfaces("review-wrx-sti-sti", root);
    assert.equal(bulb.material.emissiveIntensity, 0);
    assert.equal(spare.material.emissiveIntensity, 60);
    assert.equal(leds.material.emissiveIntensity, .35);
    assert.equal(leds.material.emissive.getHex(), 0xffffff);
    assert.equal(other.material.emissiveIntensity, 35);
    assert.equal(side.material.emissiveIntensity, 5);
    restore();
    assert.equal(leds.material, lights);
    assert.equal(lights.emissiveIntensity, 35);
    assert.equal(bulb.material, glow);
    assert.equal(glow.emissiveIntensity, 60);
  }
});

test("C8 mixed draws split windows from lights and reject a changed island", () => {
  const glass = new MeshStandardMaterial({ name: "Other Glasses than Windshield" });
  const back = piece("rear", glass, 2818, 10482), door = piece("door", glass, 220, 762);
  const a = back.geometry, b = door.geometry;
  a.index.array.fill(64, 186);
  b.attributes.position.setX(0, -.22);
  b.attributes.position.setX(1, .12);
  b.index.array.fill(1, 372);
  const root = new Group();
  root.add(back, door);
  const run = () => prepareTrialSurfaces("review-corvette-stingray-c8-2019", root);
  let restore = run();
  for (const node of [back, door]) {
    assert.ok(node.material[0].userData.cabinWindow);
    assert.ok(node.material[1].userData.opticalCover);
    assert.equal(node.material[1].userData.cabinWindow, undefined);
  }
  assert.deepEqual(back.geometry.groups.map(g => [g.start, g.count, g.materialIndex]), [[0, 186, 0], [186, 10296, 1]]);
  assert.deepEqual(door.geometry.groups.map(g => [g.start, g.count, g.materialIndex]), [[0, 372, 1], [372, 390, 0]]);
  restore();
  assert.equal(back.geometry, a);
  assert.equal(door.geometry, b);
  assert.equal(door.material, glass);
  a.index.setX(185, 64);
  b.index.setX(371, 1);
  restore = run();
  assert.equal(back.geometry, a);
  assert.equal(door.geometry, b);
  restore();
});

test("Trueno only lights the paired red regions of the rear atlas", () => {
  const light = piece("tail", new MeshStandardMaterial({ name: "AE86:MI_Light1" }), 726, 2820);
  const p = light.geometry.attributes.position, index = light.geometry.index;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, .41, .69, -2.05);
  for (const [offset, sign] of [[374, 1], [377, -1]]) {
    p.setXYZ(offset, sign * .722, .648, -2.100);
    p.setXYZ(offset + 1, sign * .48, .778, -1.959);
    p.setXYZ(offset + 2, sign * .5, .7, -2.04);
  }
  for (let i = 1308; i < 2532; i++) index.setX(i, 374 + (i - 1308) % 6);
  const run = () => measureReviewLamps("review-trueno-ae86-1985", light);
  const result = run();
  assert.equal(result.brakes, 408);
  assert.equal(result.headlights, 0);
  assert.equal(result.geometry.index.count, 1224);
  result.geometry.dispose();
  index.setX(2532, 375);
  assert.equal(run(), undefined);
});

for (const variant of ["1985", "pandem-v1"]) test(`Trueno ${variant} draws cabin cutouts before tint and a single glass layer`, () => {
  const root = new Group(), atlas = new Texture();
  const blend = name => new MeshStandardMaterial({ name: "AE86:MI_" + name, side: DoubleSide,
    transparent: true, depthWrite: false });
  const trim = blend("Cabin_Leather_B1"), dashboard = blend("Dashboard1"), surround = blend("Exhaust1");
  trim.map = atlas;
  const glass = blend("Glass1"), grille = blend("Grid_A1");
  glass.opacity = .24;
  const seat = piece("seat", trim, 6, 6), back = piece("rear", trim, 6, 6);
  const single = piece("other", glass, 499, 2415);
  const otherDoor = variant === "1985" ? piece("other", glass, 188, 348) : piece("other", glass, 270, 1044);
  const doors = variant === "1985" ? [[270, 1044], [270, 1044]] :
    [[188, 348], [178, 696], [192, 348], [178, 696]];
  const panes = [...doors, [153, 636], [242, 1164], [499, 2418], [336, 1386]]
    .map(([v, i]) => piece("window", glass, v, i));
  const dash = piece("dash", dashboard, 6, 6), frame = piece("door", surround, 6, 6);
  const grid = piece("grille", grille, 6, 6);
  root.add(single, ...panes, otherDoor, seat, back, dash, frame, grid);
  const original = root.children.map(m => m.material);
  for (let pass = 0; pass < 2; pass++) {
    const restore = prepareTrialSurfaces("review-trueno-ae86-" + variant, root);
    assert.equal(single.material.side, DoubleSide);
    assert.equal(otherDoor.material.side, DoubleSide);
    for (const pane of panes) {
      const m = pane.material;
      assert.equal(m, panes[0].material);
      assert.ok(m.userData.cabinWindow && m.transparent && m.depthTest && !m.depthWrite);
      assert.equal(m.side, FrontSide);
      assert.equal(m.opacity, .32);
    }
    for (const node of [seat, back, dash, frame]) {
      const m = node.material;
      assert.ok(!m.transparent && m.depthWrite && m.depthTest && !m.userData.cabinWindow);
      assert.equal(m.side, DoubleSide);
      assert.equal(m.alphaTest, m.map === atlas ? .5 : 0);
    }
    assert.equal(seat.material, back.material);
    assert.equal(seat.material.map, atlas);
    assert.equal(grid.material, grille);
    assert.ok(trim.transparent && !trim.depthWrite && !trim.alphaTest);
    let disposed = 0;
    for (const m of [panes[0].material, seat.material]) m.addEventListener("dispose", () => disposed++);
    restore();
    assert.equal(disposed, 2);
    root.children.forEach((m, i) => assert.equal(m.material, original[i]));
  }
  const restore = prepareTrialSurfaces("review-trueno-ae86-project-d", root);
  assert.equal(panes[0].material.side, DoubleSide);
  assert.equal(seat.material, trim);
  restore();
});

test("Torrey separates front buckets and covers, fits only the two projectors and restores both atlases", () => {
  const id = "review-corvette-stingray-harlows", root = new Group();
  const original = name => new MeshStandardMaterial({ name, transparent: true, depthWrite: false,
    map: new Texture(), emissiveMap: new Texture(), normalMap: new Texture() });
  const glass = original("Light_glass"), housing = original("Light"), turn = original("orange_glass");
  const cover = piece("covers", glass, 1923, 6858), bucket = piece("lights", housing, 6304, 17268);
  const marker = piece("turn", turn, 36, 96);
  const g = cover.geometry, h = bucket.geometry;
  const idx = g.index.array, p = g.attributes.position;
  cover.rotation.x = Math.PI / 2;
  cover.position.z = .00861;
  for (let v=0;v<p.count;v++) p.setZ(v, -.7);
  p.setXYZ(0, -.93508, -2.18906, -.8634);
  p.setXYZ(205, .86687, 2.14482, -.58210);
  idx.fill(205, 684, 6294);
  for (const [first, last, v, x] of [[228,268,149,.64], [586,694,545,.64],
    [712,752,623,-.76], [1070,1178,1019,-.76]]) {
    p.setXYZ(v, x, 1.86, -.64);
    p.setXYZ(v+1, x+.02, 1.86, -.64);
    p.setXYZ(v+2, x, 1.86, -.67);
    for (let t=first;t<last;t++) idx.set([v,v+1,v+2],3*t);
  }
  h.attributes.position.setY(1463, 1.8);
  h.index.array.fill(1463, 3882, 17124);
  root.add(cover, bucket, marker);
  const measured = measureReviewLamps(id, root);
  assert.equal(measured.headlights, 296);
  assert.equal(measured.brakes, 0);
  assert.equal(measured.geometry.index.count, 888);
  measured.geometry.dispose();
  const restore = prepareTrialSurfaces(id, root);
  for (const [mesh, source, count] of [[cover,glass,5610], [bucket,housing,13242]]) {
    assert.equal(mesh.material[0], source);
    assert.equal(mesh.geometry.groups[1].count, count);
    assert.ok(source.transparent && !source.depthWrite);
  }
  const front = bucket.material[1], lens = cover.material[1];
  assert.ok(!front.transparent && front.depthWrite && front.depthTest);
  for (const key of ["map","normalMap","emissiveMap"]) assert.equal(front[key], housing[key]);
  assert.ok(lens.transparent && !lens.depthWrite && lens.userData.opticalCover);
  assert.equal(lens.opacity, .055);
  assert.equal(lens.roughness, .065);
  assert.equal(marker.material, turn);
  restore();
  assert.equal(cover.geometry, g);
  assert.equal(bucket.geometry, h);
  assert.equal(cover.material, glass);
  assert.equal(bucket.material, housing);
  idx[684] = 205;
  assert.equal(measureReviewLamps(id, root), undefined);
  idx[684] = 0;
  const reset = prepareTrialSurfaces(id, root);
  assert.equal(cover.material, glass);
  assert.equal(cover.geometry, g);
  reset();
});

test("STI front and rear covers render a single wall and leave the optical chambers distinct", () => {
  const root = new Group();
  const glass = new MeshStandardMaterial({ name: "Brake Light Glass", side: DoubleSide });
  const front = piece("Front_Lights", new MeshStandardMaterial({name:"White Glass"}),796,4752);
  const tail = piece("Rear_Lights",glass,1844,11040);
  const stop = piece("Rear_Window_Light_Cover",glass,352,528);
  const red = piece("Rear_Light_Cover",new MeshStandardMaterial({ name:"Rear light lens" }),836,4992);
  const spare = piece("changed",glass,1844,11043);
  const black = new MeshStandardMaterial({name:"Front Light Backdrop",color:0x090909});
  const bowl = piece("projector",black,2860,16896), housing=piece("housing",black,1428,8544);
  const high = piece("high", new MeshStandardMaterial({name:"Rear Window Lights.001",emissiveIntensity:35}),5576,24576);
  root.add(front,tail,stop,red,spare,bowl,housing,high);
  const originals = root.children.map(x=>x.material);
  const dispose = prepareTrialSurfaces("review-wrx-sti-sti", root);
  for (const draw of [front,tail,stop]) {
    assert.equal(draw.material.side,FrontSide);
    assert.ok(draw.material.transparent && !draw.material.depthWrite && draw.material.userData.opticalCover);
    assert.equal(draw.material.opacity,.055);
  }
  assert.equal(high.material.emissiveIntensity,0);
  assert.ok(!red.material.transparent && red.material.depthWrite && red.material.side === FrontSide);
  assert.ok(red.material.color.r > 6*red.material.color.g);
  assert.notEqual(bowl.material, black);
  assert.equal(housing.material,black);
  assert.equal(spare.material,glass);
  dispose();
  root.children.forEach((x,i)=>assert.equal(x.material,originals[i]));
});

test("STI high stop uses only its rear cap and cannot take the main lamps down", () => {
  const root = new Group();
  function pair(name, v, n, left, right, bottom, top, back, front) {
    const part = piece(name, new MeshStandardMaterial({name}), v, n);
    const p = part.geometry.attributes.position;
    for (let i=0; i<v; i++) p.setXYZ(i, left,bottom,back);
    for (const [offset,x] of [[0,left],[3,right]]) {
      p.setXYZ(offset,x,bottom,back);
      p.setXYZ(offset+1,x,top,front);
      p.setXYZ(offset+2,x*.95,bottom,back);
    }
    for (let i=0; i<n; i++) part.geometry.index.setX(i, i%6);
    root.add(part);
    return part;
  }
  pair("Light Bulb",140,576,-.7533,.7603,.7279,.7822,2.0404,2.0438);
  pair("Bright Lights.001",812,3072,-.6712,.6813,.9614,1.0973,-2.2257,-2.1454);
  const cap = pair("Brake Light Glass",352,528,-.0915,.0977,1.2537,1.2953,-1.7129,-1.708);
  const index = cap.geometry.index;
  for (let i=192; i<384; i+=3) index.setXYZ(i,0,1,3);
  const run = () => measureReviewLamps("review-wrx-sti-sti",root);
  const lit = run();
  assert.equal(lit.headlights,192);
  assert.equal(lit.brakes,1088);
  const roles = lit.geometry.getAttribute("lensRole");
  assert.equal([...lit.geometry.index.array].filter(i => roles.getX(i) === 5).length,192);
  index.setXYZ(192,0,3,1);
  assert.equal(run().brakes,1024);
  root.remove(cap);
  assert.equal(run().brakes,1024);
});
