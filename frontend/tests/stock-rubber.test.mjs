import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {
  BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group,
  Mesh, MeshStandardMaterial, ShaderLib, SkinnedMesh, Texture, UniformsUtils,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { applyStockRubber, hasStockRubber } from "../src/vehicles/tools/stockRubber.ts";
import { acquireTireMaps } from "../src/vehicles/cosmetics/tireSurface.ts";
import { machineAlloy } from "../src/vehicles/tools/fleetFinish.ts";

const tire = () => new CylinderGeometry(1, 1, .5, 32, 1, true).rotateZ(Math.PI / 2);
const stock = (name = "tire") => new MeshStandardMaterial({name, map: new Texture()});

function compile(material, renderer = {}) {
  const standard = ShaderLib.standard;
  const shader = {
    uniforms: UniformsUtils.clone(standard.uniforms),
    vertexShader: standard.vertexShader,
    fragmentShader: standard.fragmentShader,
  };
  material.onBeforeCompile(shader, renderer);
  return shader;
}

// Reproduce donor position/index counts with one or two cylindrical bands.
// The signature tests need neither donor archives nor a browser image loader.
function bands(vertices, indices, offset = 0) {
  const centers = offset ? [-offset, offset] : [0];
  const steps = Math.floor(vertices / (2 * centers.length));
  const points = new Float32Array(vertices * 3), faces = [];
  for (const [band, center] of centers.entries()) {
    const start = 2 * steps * band;
    for (let i = 0; i < steps; i++) {
      const angle = 2 * Math.PI * i / steps;
      const a = start + 2 * i, b = start + 2 * ((i + 1) % steps);
      for (const edge of [0, 1]) points.set([
        (center + (edge * 2 - 1) * (1 - offset)) * .25, Math.cos(angle), Math.sin(angle),
      ], (a + edge) * 3);
      faces.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(points, 3));
  g.setIndex(Array.from({length: indices}, (_, i) => faces[i % faces.length]));
  return g;
}

test("shared geometry reuses one finish per car and keeps all six maps alive across independent releases", () => {
  const source = stock(), geometry = tire(), body = new Group(), steering = new Group();
  const wheels = Array.from({length: 4}, () => new Mesh(geometry, source));
  body.add(...wheels.slice(0, 2));
  steering.add(...wheels.slice(2));
  const other = new Mesh(geometry, source);
  const release = applyStockRubber(body, "brz", steering);
  const second = applyStockRubber(other, "brz");
  const finish = wheels[0].material;
  assert.ok(wheels.every(m => hasStockRubber(m) && m.material === finish && m.geometry === geometry));
  assert.notEqual(finish, source);
  assert.notEqual(other.material, finish);
  assert.equal(finish.map, source.map);
  const first = compile(finish).uniforms, next = compile(other.material).uniforms;
  const {road, sidewall, release: dropReference} = acquireTireMaps("street");
  const maps = {
    treadColor: road.map, treadNormal: road.normalMap, treadRough: road.roughnessMap,
    wallColor: sidewall.map, wallNormal: sidewall.normalMap, wallRough: sidewall.roughnessMap,
  };
  const disposed = [];
  for (const [key, texture] of Object.entries(maps)) {
    assert.equal(first[key].value, texture);
    assert.equal(next[key].value, texture);
    texture.addEventListener("dispose", () => disposed.push(key));
  }
  dropReference();
  let releases = 0;
  finish.addEventListener("dispose", () => releases++);
  const replacement = stock("repair");
  wheels[0].material = replacement;
  release();
  release();
  assert.equal(releases, 1);
  assert.equal(wheels[0].material, replacement);
  assert.ok(wheels.slice(1).every(m => m.material === source));
  const churn = () => ["sport", "tour", "mud", "at"].forEach(pattern => acquireTireMaps(pattern).release());
  churn();
  assert.deepEqual(disposed, []);
  assert.ok(hasStockRubber(other));
  second();
  assert.equal(other.material, source);
  churn();
  assert.deepEqual(disposed.sort(), Object.keys(maps).sort());
});

test("Skyline hardware, ambiguous slots, non-circular and unsplit multi-wheel meshes stay authored", () => {
  const g = tire(), source = stock(), root = new Group();
  const hub = "rNissan_SkylineGTRR34F2_1999_Wheel1A_3D_3DWheel1A_Material1.012";
  root.add(...[hub, "wheel", "wheel1A", "rim", "tire decal", "tire brake", "steering tire"]
    .map(name => new Mesh(g, stock(name))));
  root.add(new Mesh(g, [source, stock("rim")]), new SkinnedMesh(g, source),
    new Mesh(g, Object.assign(stock(), {transparent: true})),
    new Mesh(new BoxGeometry(.5, 2, 2, 4, 4, 4), source),
    new Mesh(mergeGeometries([g, tire().translate(0, 0, 4)]), source));
  const originals = root.children.map(m => m.material);
  const release = applyStockRubber(root, "skyline34");
  root.children.forEach((m, i) => {
    assert.equal(hasStockRubber(m), false);
    assert.equal(m.material, originals[i]);
  });
  release();
});

test("split GT-R wheel views sample only their own indices and retain separate projection origins", () => {
  const first = tire().translate(0, 0, -2), second = tire().translate(0, 0, 2);
  const packed = mergeGeometries([first, second]), source = stock(), root = new Group();
  for (const [i, part] of [first, second].entries()) {
    const view = new BufferGeometry(), count = part.index.count;
    view.setAttribute("position", packed.attributes.position);
    view.setIndex(Array.from(packed.index.array.slice(i * count, (i + 1) * count)));
    part.computeBoundingBox();
    view.boundingBox = part.boundingBox.clone();
    root.add(new Mesh(view, source));
  }
  const release = applyStockRubber(root, "stage-nissan-gt-r-black-edition");
  assert.ok(root.children.every(hasStockRubber));
  const [a, b] = root.children.map(m => compile(m.material).uniforms);
  assert.deepEqual(a.rubberOrigin.value.toArray(), [0, 0, -2, 1]);
  assert.deepEqual(b.rubberOrigin.value.toArray(), [0, 0, 2, 1]);
  assert.deepEqual(a.rubberAxle.value.toArray(), [1, 0, 0, .25]);
  assert.equal(a.treadColor.value, b.treadColor.value);
  release();
});

test("Miata tires require a reviewed model, a wheel node and the measured primitive signature", () => {
  const source = stock("Scene_-_Root.002"), root = new Group();
  const wheel = new Mesh(bands(6491, 37311), source);
  wheel.name = "Object_4001_Scene_-_Root002_0";
  const trim = new Mesh(wheel.geometry, source);
  const revised = new Mesh(bands(6491, 37308), source);
  revised.name = "Object_4002_Scene_-_Root002_0";
  root.add(wheel, trim, revised);
  for (const id of ["review-miata-mx5-base", "review-miata-mx5-mx5", "unknown"]) {
    const release = applyStockRubber(root, id);
    assert.equal(hasStockRubber(wheel), id !== "unknown");
    assert.equal(trim.material, source);
    assert.equal(revised.material, source);
    release();
    assert.equal(wheel.material, source);
  }
});

test("dual rear tires and Silverado tread strips use their own measured cross sections", () => {
  for (const [id, parent, name, slot, v, n, offset, mode] of [
    ["review-f450-platinum", "", "Rubber_Rear_Left", "Tire_Truck", 1234, 7104, .51, 0],
    ["review-s730-2016", "", "Wheel_BR_tire", "tire", 26893, 54615, .54, 0],
    ["stage-silverado-ambulance", "wheel_lb", "Mesh_6_1", "Material_53", 104, 312, .555, 1],
    ["stage-silverado-ambulance", "wheel_lf", "Mesh_8_1", "Material_57", 52, 156, 0, 1],
    ["stage-silverado-ambulance", "wheel_lf", "Mesh_8", "Material_56", 1276, 3114, 0, -1],
  ]) {
    const node = new Mesh(bands(v, n, offset), stock(slot));
    node.name = name;
    const group = new Group().add(node);
    group.name = parent;
    const release = applyStockRubber(group, id);
    assert.ok(hasStockRubber(node), name);
    assert.deepEqual(compile(node.material).uniforms.rubberLayout.value, [offset, mode]);
    release();
    if (parent) {
      group.name = "body";
      const restoreBody = applyStockRubber(group, id);
      assert.equal(hasStockRubber(node), false);
      restoreBody();
    }
  }
});

test("stock and alloy shader hooks compose over Three's standard material without changing the donor", () => {
  const source = stock("Wheel1A"), renderer = {}, marker = {value: 42};
  let receiver, calls = 0;
  source.onBeforeCompile = function(shader, context) {
    receiver = this;
    assert.equal(context, renderer);
    shader.uniforms.donor = marker;
    calls++;
  };
  machineAlloy(source, {expression: "0.5", scale: 1});
  const donorKey = source.customProgramCacheKey();
  const node = new Mesh(tire(), source);
  const release = applyStockRubber(node, "charger70");
  const shader = compile(node.material, renderer);
  assert.equal(calls, 1);
  assert.equal(receiver, node.material);
  assert.equal(shader.uniforms.donor, marker);
  assert.equal(shader.uniforms.rubberScale.value.z, .83);
  assert.notEqual(shader.vertexShader, ShaderLib.standard.vertexShader);
  assert.notEqual(shader.fragmentShader, ShaderLib.standard.fragmentShader);
  assert.notEqual(node.material.customProgramCacheKey(), donorKey);
  release();
  assert.equal(node.material, source);
  assert.equal(source.customProgramCacheKey(), donorKey);
  assert.equal(compile(source, renderer).uniforms.rubberOrigin, undefined);
});

test("the time machine atlas rebuilds its metal before the final rubber pass", () => {
  const donor = stock("Time_Wheel1A_Material1");
  donor.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_physical_fragment>",
      "vec2 side = vec2(0.);\ndiffuseColor.rgb = vec3(.5);\n#include <lights_physical_fragment>");
  };
  const node = new Mesh(tire(),donor);
  const release = applyStockRubber(node,"timecar");
  const {fragmentShader} = compile(node.material);
  const atlas = fragmentShader.indexOf("diffuseColor.rgb = vec3(.5)");
  const rubber = fragmentShader.lastIndexOf("diffuseColor.rgb = mix(");
  assert.ok(atlas > 0 && rubber > atlas && rubber < fragmentShader.indexOf("#include <lights_physical_fragment>"));
  assert.doesNotMatch(fragmentShader, /float side\s*=/);
  const restore = prepareGaragePointLights(node,"vehicle");
  const lit = compile(node.material).fragmentShader;
  assert.match(lit, /#include <lights_fragment_maps>\s*\{\s*#if defined\( USE_ENVMAP \)/);
  restore();
  release();
  assert.equal(node.material,donor);
});

test("garage environment bounce and the projected tire compile into distinct shader variables", () => {
  const node = new Mesh(tire(),stock());
  const release = applyStockRubber(node,"brz");
  const restore = prepareGaragePointLights(node,"vehicle");
  try {
    const shader = compile(node.material);
    assert.match(shader.fragmentShader,/RE_IndirectSpecular/);
    assert.match(shader.fragmentShader,/uniform sampler2D treadColor/);
    // The garage adds environment lighting inside the same GLSL main as the
    // donor and wheel materials. A duplicated local fails only in that room.
    const decls = text => [...text.matchAll(/\b(?:float|vec[234])\s+(\w+)\s*=/g)].map(m => m[1]);
    const split = shader.fragmentShader.split("#include <lights_fragment_maps>");
    assert.equal(split.length,2);
    const names = new Set(decls(split[0]));
    const garage = decls(split[1].split("#include <lights_fragment_end>")[0]);
    assert.ok(garage.length > 0);
    assert.deepEqual(garage.filter(name => names.has(name)), []);
  } finally { restore(); release(); }
});

test("Spec C rubber fits only the measured sidewalls and tread on each corner", () => {
  const id = "review-wrx-sti-spec-c";
  for (const corner of ["fl", "fr", "bl", "br"]) {
    for (const [suffix, material, vertices, indices, mode] of [
      ["1", "mat_11", 160, 540, -1],
      ["2", "mat_12", 123, 480, 1],
    ]) {
      const node = new Mesh(bands(vertices, indices), stock(material));
      node.name = "x0_tyre_" + corner + "_" + suffix;
      const group = new Group().add(node);
      const release = applyStockRubber(group, id);
      assert.ok(hasStockRubber(node), node.name);
      assert.deepEqual(compile(node.material).uniforms.rubberLayout.value, [0, mode]);
      release();
      const restore = applyStockRubber(group, "review-wrx-sti-sti");
      assert.equal(hasStockRubber(node), false);
      restore();
      node.name = "x0_rim_" + corner + "_" + suffix;
      const restoreRim = applyStockRubber(group, id);
      assert.equal(hasStockRubber(node), false);
      restoreRim();
    }
  }
});
