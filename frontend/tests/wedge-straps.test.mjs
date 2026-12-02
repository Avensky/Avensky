import assert from "node:assert/strict";
import test from "node:test";
import {
  BoxGeometry, Float32BufferAttribute, MeshBasicMaterial, SkinnedMesh, SphereGeometry, TorusGeometry,
  Uint16BufferAttribute, Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { fitWedgeStraps } from "../src/game/characters/fittedWardrobe/wedgeStraps.ts";

const center = .095;
function shoePart(geometry, u, v, joint) {
  const pos = geometry.getAttribute("position"), uv = geometry.getAttribute("uv");
  const indices = [], weights = [];
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, u, v);
    indices.push(joint, 0, 0, 0);
    weights.push(1, 0, 0, 0);
  }
  geometry.setAttribute("skinIndex", new Uint16BufferAttribute(indices, 4));
  geometry.setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));
  return new SkinnedMesh(geometry, new MeshBasicMaterial());
}

function pair() {
  const shoes = [], skin = [];
  for (const side of [-1, 1]) {
    const x = side * center;
    shoes.push(
      shoePart(new TorusGeometry(.019, .002, 6, 32).rotateX(Math.PI / 2).translate(x, .075, -.045), .85, .024, 1),
      shoePart(new BoxGeometry(.08, .009, .22).translate(x, .006, 0), .82, .45, 2),
      shoePart(new BoxGeometry(.072, .004, .014).translate(x, .037, .068), .64, .7, 3));
    skin.push(new SphereGeometry(1, 36, 24).scale(.027, .049, .034).translate(x, .075, -.045));
    for (const [offset, width] of [[-.019, .011], [.006, .009]]) {
      skin.push(new BoxGeometry(2 * width, .015, .059).translate(x + side * offset, .021, .075));
    }
  }
  return { shoes, body: new SkinnedMesh(mergeGeometries(skin)) };
}

test("each slingback clears its ankle and a skinned post joins the existing strap to the sole in the first toe gap", () => {
  const { shoes, body } = pair();
  const sources = shoes.map(mesh => mesh.geometry);
  const fit = fitWedgeStraps(shoes, body);
  assert.equal(fit.posts.length, 2);
  for (const [i, side] of [-1, 1].entries()) {
    const part = i * 3;
    assert.notEqual(shoes[part].geometry, sources[part]);
    assert.equal(shoes[part + 1].geometry, sources[part + 1]);
    const p = new Vector3();
    const strap = shoes[part].geometry.attributes.position;
    for (let k = 0; k < strap.count; k++) {
      p.fromBufferAttribute(strap, k);
      assert.ok(((p.x - side * center) / .027) ** 2 + ((p.z + .045) / .034) ** 2 > 1);
    }
    const post = fit.posts[i];
    assert.equal(post.material, shoes[part + 2].material);
    const {position, skinIndex, skinWeight, uv} = post.geometry.attributes;
    for (let j = 0; j < position.count; j++) {
      const local = side * position.getX(j) - center;
      assert.ok(local > -.008 && local < -.003);
      assert.equal(skinIndex.getX(j), j < 8 ? 2 : 3);
      assert.equal(skinWeight.getX(j), 1);
      assert.ok(Math.abs(uv.getX(j) - .64) < .002);
    }
  }
});

test("the equipped foot morph closes the toe gap without changing the shared donor", () => {
  const { shoes, body } = pair();
  const pos = body.geometry.attributes.position, closed = pos.clone();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    if (pos.getZ(i) > 0 && Math.abs(x) < center - .005) closed.setX(i, x + Math.sign(x) * .009);
  }
  body.geometry.morphAttributes.position = [closed];
  body.morphTargetDictionary = { WedgeFootFit: 0 };
  const fit = fitWedgeStraps(shoes, body);
  assert.equal(fit.posts.length, 0);
  assert.equal(body.geometry.attributes.position, pos);
});

test("a repacked atlas still routes both heel bands behind the heel and keeps the sole in place", () => {
  const { shoes, body } = pair();
  for (const mesh of shoes) {
    const uv = mesh.geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, .5, .5);
  }
  const soles = [shoes[1].geometry, shoes[4].geometry];
  for (const i of [0, 3]) shoes[i].geometry.translate(0, 0, .025);
  const result = fitWedgeStraps(shoes, body);
  assert.equal(result.posts.length, 2);
  for (const [foot, i] of [0, 3].entries()) {
    const band = shoes[i].geometry, x = (foot ? 1 : -1) * center;
    const pos = band.getAttribute("position"), acrossBack = [];
    for (let j = 0; j < pos.count; j++) {
      if (Math.abs(pos.getX(j) - x) < .003 && pos.getZ(j) < -.045) acrossBack.push(pos.getZ(j));
    }
    assert.ok(acrossBack.length > 0);
    assert.ok(Math.max(...acrossBack) < -.079);
    assert.equal(shoes[i + 1].geometry, soles[foot]);
  }
});

test("a wide rear panel clears the heel between its two outside corners", () => {
  const { shoes, body } = pair();
  for (const [foot, side] of [-1, 1].entries()) {
    const panel = new TorusGeometry(.04, .001, 6, 4).rotateX(Math.PI / 2).rotateY(Math.PI / 4)
      .translate(side * center, .075, -.045);
    shoes[foot * 3] = shoePart(panel, .5, .5, 1);
  }
  fitWedgeStraps(shoes, body);
  for (const [foot, side] of [-1, 1].entries()) {
    const { index, attributes } = shoes[foot * 3].geometry;
    let crossings = 0;
    for (let i = 0; i < index.count; i += 3) for (let k = 0; k < 3; k++) {
      const a = new Vector3().fromBufferAttribute(attributes.position, index.getX(i + k));
      const b = new Vector3().fromBufferAttribute(attributes.position, index.getX(i + (k + 1) % 3));
      const t = (side * center - a.x) / (b.x - a.x);
      if (!(t >= 0 && t <= 1)) continue;
      const point = a.lerp(b, t);
      if (point.z >= -.045) continue;
      crossings++;
      assert.ok(point.z < -.080, "the inside of the rear panel must pass behind the heel");
    }
    assert.ok(crossings > 0);
  }
});

test("the authored T stays centered while a separate toe post clears the first toe gap", () => {
  const { shoes, body } = pair();
  for (const [i,side] of [-1,1].entries()) {
    const x=side*center;
    shoes[i*3+2].geometry.translate(0,-.014,0);
    shoes.push(shoePart(new BoxGeometry(.009,.004,.006).translate(x+side*.003,.025,.067),.58,.66,3));
  }
  const result=fitWedgeStraps(shoes,body);
  assert.equal(result.posts.length,2);
  for (const [i,side] of [-1,1].entries()) {
    const pos=shoes[6+i].geometry.attributes.position;
    const xs=Array.from({length:pos.count},(_,j)=>pos.getX(j));
    const midpoint=(Math.min(...xs)+Math.max(...xs))/2;
    const post=result.posts[i].geometry.attributes.position;
    const divider=(post.getX(8)+post.getX(12))/2;
    assert.ok(Math.abs(midpoint-side*(center+.003))<.00001);
    assert.ok(side*(divider-midpoint)<-.003);
    const band=shoes[i*3+2].geometry.attributes.position;
    for (let j=0;j<band.count;j++) {
      const x=side*band.getX(j)-center;
      if ((x>-.029 && x<-.009) || (x>-.002 && x<.014)) assert.ok(band.getY(j)>.029);
    }
  }
});
