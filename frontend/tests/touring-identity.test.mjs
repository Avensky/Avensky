import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { cleanTouringIdentity } from "../src/vehicles/tools/touringIdentity.ts";
import { mountLicensePlate } from "../src/vehicles/cosmetics/licensePlate.ts";
import { plateHolders } from "../src/vehicles/cosmetics/plateFits.ts";

function draw(name, slot, vertices, indices) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(3 * vertices), 3));
  g.setIndex(new BufferAttribute(Uint32Array.from({ length: indices }, (_, i) => i % vertices), 1));
  const m = new Mesh(g, new MeshStandardMaterial({name: slot}));
  m.name = name;
  return m;
}

test("VXR trims only recognized chrome leaves and restores them on disposal", () => {
  const root = new Group();
  const oval = draw("polySurface424", "Chrome", 833, 2952);
  const grille = draw("polySurface420", "Chrome", 146, 510);
  const changed = draw("polySurface219", "Chrome", 1333, 5214);
  root.add(oval, grille, changed);
  assert.equal(cleanTouringIdentity("landcruiser", root), undefined);
  const undo = cleanTouringIdentity("review-land-cruiser-lc300-vxr", root);
  assert.equal(oval.visible, false);
  assert.equal(grille.visible, true);
  assert.equal(changed.visible, true);
  undo();
  assert.equal(oval.visible, true);
});

test("Palomar brake artwork uses unmarked red without overwriting another car's atlas", () => {
  const root = new Group();
  const brake = draw("mSM_Brake_FL_0000", "m:MAT_Tire_Brake_048", 847, 1989);
  const cached = brake.geometry;
  cached.setAttribute("uv", new BufferAttribute(new Float32Array(847 * 2).fill(.4), 2));
  root.add(brake);
  const undo = cleanTouringIdentity("review-bmw-m3-e46-gtr-2005", root);
  const v = cached.index.getX(420 * 3);
  assert.ok(Math.abs(brake.geometry.attributes.uv.getX(v) - .2) < 1e-6);
  assert.ok(Math.abs(cached.attributes.uv.getX(v) - .4) < 1e-6);
  assert.equal(brake.geometry.attributes.uv.getX(0), cached.attributes.uv.getX(0));
  undo();
  assert.equal(brake.geometry, cached);
});

test("Sigma paint clears the baked shadow while retaining the shared atlas and previous shader", () => {
  const mesh = draw("Mesh038_1", "Ext_CarPaint", 5867, 32367);
  mesh.geometry.setAttribute("uv", new BufferAttribute(new Float32Array(5867 * 2), 2));
  const source = mesh.material;
  source.map = new Texture();
  source.onBeforeCompile = shader => { shader.fragmentShader += "\n// original"; };
  const undo = cleanTouringIdentity("review-fortuner-sigma4", mesh);
  // The same source is still used on another panel. Preparing both for the
  // garage must not pull the sibling's lighting hook into the cleaned copy.
  const sibling = new Mesh(mesh.geometry, source);
  const release = prepareGaragePointLights(new Group().add(mesh, sibling), "vehicle");
  const shader = {fragmentShader: "#include <map_fragment>\n#include <lights_fragment_maps>"};
  mesh.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /original/);
  assert.match(shader.fragmentShader, /vMapUv/);
  assert.equal(mesh.material.map, source.map);
  assert.equal(shader.fragmentShader.match(/vec3 vehicleNormal =/g)?.length, 1);
  release();
  undo();
  assert.equal(mesh.material, source);
});

test("measured trial plates stay attached in local coordinates including the angled Rubicon holder", t => {
  const old = globalThis.document;
  const noop = () => {};
  const context = new Proxy({canvas:{}, createLinearGradient:()=>({addColorStop:noop})}, {
    get(target,key) { return target[key] ?? noop; },
  });
  globalThis.document = {createElement:()=>({ getContext:()=>context })};
  t.after(() => { if (old) globalThis.document = old; else delete globalThis.document; });
  for (const id of ["review-land-cruiser-lc300-vxr", "review-bmw-m3-e46-gtr-2005",
    "review-wrangler-unlimited-rubicon-2013"]) {
    const root = new Group();
    const mounts = plateHolders(id);
    for (const {mesh,vertices,indices} of mounts) root.add(draw(mesh,"holder",vertices,indices));
    const plate = mountLicensePlate(root, id, {plateText:"COAST"}, true);
    assert.ok(plate);
    const rear = root.getObjectByName("custom-rear-plate");
    assert.equal(rear.parent.name, mounts[0].mesh);
    if (id.includes("wrangler")) {
      const v = rear.geometry.attributes.position;
      const dz = v.getZ(1) - v.getZ(0), dx = v.getX(1) - v.getX(0);
      assert.ok(Math.abs(dz / dx - .08746) < .00001);
    }
    if (id.includes("lc300")) assert.equal(root.getObjectByName("custom-front-plate").material, rear.material);
    plate.dispose();
    assert.equal(root.getObjectByName("custom-rear-plate"), undefined);
  }
});

test("XV70 loses the grille and trunk marks while the plates, grille bars and wheel hardware survive", () => {
  const root = new Group(), id = "review-camry-xv70-hybrid";
  const grille = draw("Mesh069_2", "Ex_chrome", 9005, 44550);
  const hatch = draw("Mesh085_7", "Ex_chrome", 15033, 54921);
  const front = draw("Mesh069_8", "Decals", 219, 1032);
  const rear = draw("Mesh085_8", "Decals", 105, 492);
  const axle = draw("Mesh003_6", "Ex_chrome", 6060, 26820);
  const cap = draw("polySurface27", "Ex_chrome", 1568, 8436);
  const ring = draw("polySurface26", "Ex_chrome", 190, 912);
  const color = draw("Mesh085_9", "Ex_blue", 158, 810);
  const plate = draw("Mesh085_4", "EX_CarPaint", 9196, 40173);
  root.add(grille,hatch,front,rear,axle,cap,ring,color,plate);
  const original = root.children.map(m => m.geometry);
  for (const g of original) g.index.array.fill(0);
  const area = (mesh, a, b, v, point, count = 3) => {
    const g = mesh.geometry;
    for (let j = a*3; j < b*3; j++) {
      const k = v + (j - a*3) % count;
      g.index.setX(j, k);
      g.attributes.position.setXYZ(k, ...point);
    }
  };
  area(grille,0,2992,11,[1.286,1.546,-.893]);
  area(grille,2992,5973,15,[1.286,1.546,.893]);
  area(grille,14845,14850,15,[1.286,1.546,.893]);
  area(grille,11864,14842,7395,[.046529,1.425141,.024413]);
  area(hatch,0,2807,21,[.507133,-.252263,.159729]);
  area(hatch,2807,5798,1643,[.511216,-.166522,-.00644]);
  // The hatch emblem has one final interleaved face after the hybrid text.
  area(hatch,10422,10423,1643,[.511216,-.166522,-.00644]);
  area(hatch,7006,10422,3930,[.483964,-.493055,-.400317]);
  // Two connected stretches of unbranded trim. Part of this chrome crosses
  // the script area. Dropping only that part would leave a torn edge.
  area(hatch,5798,6700,3100,[.507133,-.252263,.159729]);
  area(hatch,6700,7006,3103,[.411,-.278,-.530]);
  hatch.geometry.index.setX(6700*3,3100);
  area(front,223,343,138,[.051579,1.407018,.058239],81);
  area(rear,0,120,1,[.50686,-.178856,-.042425],81);
  area(axle,0,2822,4,[3.833,1.080,.875]);
  area(axle,2822,5644,7,[3.833,1.080,-.875]);
  assert.equal(cleanTouringIdentity("supra",root),undefined);
  const undo = cleanTouringIdentity(id,root);
  for (const [mesh,faces] of [[grille,8956],[hatch,9215],[front,120],[rear,120],[axle,5644]]) {
    assert.equal(mesh.geometry.index.count, original[root.children.indexOf(mesh)].index.count - 3*faces);
    if (mesh === hatch) {
      assert.deepEqual(mesh.geometry.index.array.slice(0,1208*3),original[1].index.array.slice(5798*3,7006*3));
      assert.ok(mesh.geometry.index.array.slice(1208*3).every(i => i === 0));
    } else assert.ok(mesh.geometry.index.array.every(i => i === 0));
  }
  assert.deepEqual([cap,ring,color].map(m => m.visible), [false,true,false]);
  assert.equal(plate.geometry,original.at(-1));
  undo();
  root.children.forEach((m,i) => {
    assert.equal(m.geometry,original[i]);
    assert.equal(m.visible,true);
  });
  // Unknown exports with a shared island must retain the source grille.
  grille.geometry.index.setX(6800*3,7395);
  assert.equal(cleanTouringIdentity(id,grille),undefined);
  assert.equal(grille.geometry,original[0]);
});

test("XV70 paint repair levels the oval on an owned lid and preserves the plate edge and fender shape", () => {
  const lid=draw("Mesh085_4","EX_CarPaint",9196,40173);
  const sides=draw("Mesh001","EX_CarPaint",44445,223512);
  const originals=[lid,sides].map(mesh=>{
    const g=mesh.geometry, count=g.attributes.position.count;
    g.setAttribute("normal",new BufferAttribute(new Float32Array(count*3),3));
    g.setAttribute("uv",new BufferAttribute(new Float32Array(count*2),2));
    g.attributes.position.setXYZ(0,.5046,-.179,0);
    g.attributes.position.setXYZ(1,.5,-.253,0);
    g.attributes.normal.setXYZ(0,1,0,0);
    g.attributes.normal.setXYZ(1,1,0,0);
    mesh.material.map=new Texture();
    return [mesh.geometry,mesh.material];
  });
  const root=new Group().add(lid,sides);
  const undo=cleanTouringIdentity("review-camry-xv70-hybrid",root);
  assert.notEqual(lid.geometry,originals[0][0]);
  assert.equal(sides.geometry,originals[1][0]);
  assert.ok(Math.abs(lid.geometry.attributes.position.getX(0)-.49522)<.0001);
  assert.equal(lid.geometry.attributes.position.getX(1),.5);
  assert.ok(originals[0][0].attributes.position.getX(0)>.504);
  // Simulate other panels sharing both source materials in the furnished bay.
  const siblings = originals.map(([geometry,material])=>new Mesh(geometry,material));
  const release=prepareGaragePointLights(new Group().add(root,...siblings),"vehicle");
  for (const mesh of [lid,sides]) {
    const shader={vertexShader:"#include <begin_vertex>",fragmentShader:"#include <map_fragment>\n#include <lights_fragment_maps>"};
    mesh.material.onBeforeCompile(shader);
    assert.match(shader.vertexShader,/xvPanelMM = position/);
    assert.equal(shader.fragmentShader.match(/vec3 vehicleNormal =/g)?.length,1);
    assert.match(shader.fragmentShader,/texture2D\(map,cleanUV\)/);
    assert.match(shader.fragmentShader,/#include <map_fragment>/);
  }
  release();
  undo();
  root.children.forEach((mesh,i)=>{
    assert.equal(mesh.material,originals[i][1]);
    assert.equal(mesh.geometry,originals[i][0]);
  });
});

test("XV70 grille replaces only the detached surround with one centered, reversible insert", () => {
  const mesh=draw("Mesh069_11","Ex_Plasatic_SH",19754,97890), original=mesh.geometry;
  original.index.array.fill(0);
  for(let i=6524*3;i<6788*3;i++) original.index.setX(i,1+((i-6524*3)%420));
  original.attributes.position.setXYZ(1,.073,1.463,.013);
  const undo=cleanTouringIdentity("review-camry-xv70-hybrid",mesh);
  assert.equal(mesh.geometry.index.count,97890-264*3);
  assert.equal(mesh.children.length,1);
  const insert=mesh.children[0];
  insert.geometry.computeBoundingBox();
  const box=insert.geometry.boundingBox;
  assert.ok(box.min.z<-.083 && box.max.z>.083 && box.min.y<1.354 && box.max.y>1.464);
  assert.ok(insert.geometry.attributes.normal.getX(0)<-.85);
  undo();
  assert.equal(mesh.children.length,0);
  assert.equal(mesh.geometry,original);
});
