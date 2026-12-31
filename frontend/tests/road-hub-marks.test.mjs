import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshPhysicalMaterial, Raycaster, ShaderLib, Texture, Vector3 } from "three";
import { cleanRoadHubMarks } from "../src/vehicles/tools/roadHubMarks.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const id = "review-gr-supra-a91-cf";
const source = () => new MeshPhysicalMaterial({
  name: "rims:_TNRRims_142A18WaTNR_Rim142A_Material1", transparent: true, side: DoubleSide, metalness: .5, roughness: 0,
  map: new Texture(), normalMap: new Texture(), roughnessMap: new Texture(),
});

function rim(material, n = 5336) {
  const first = n === 5336 ? 845 : n === 5334 ? 843 : 4937;
  const g = new BufferGeometry();
  const p = new BufferAttribute(new Float32Array(n * 3), 3);
  const uv = new BufferAttribute(new Float32Array(n * 2), 2);
  // Synthetic 14-triangle ellipse with the two front-left seam duplicates.
  // The measured center and surrounding bezel occupy different atlas regions.
  const seam = n === 5336 ? 2 : 0;
  const index = new Uint16Array(n === 5414 ? 26790 : 26580).fill(16 + seam);
  for (let i = 0; i < 16; i++) {
    const a = ((i >> 1) - 3.5) * Math.PI / 8;
    const y = Math.cos(a) * (i % 2 ? .0234 : -.0235), z = Math.sin(a) * .0195;
    p.setXYZ(i + seam, .096808, y, z);
    uv.setXY(i + seam, .499155 - 20 * y, .385002 + 16 * z);
  }
  for (let t = 0; t < 14; t++)
    index.set([seam + t, seam + t + 1 + t % 2, seam + t + 2 - t % 2], 3 * t);
  if (seam) {
    p.copyAt(0, p, 2).copyAt(1, p, 4);
    uv.copyAt(0, uv, 2).copyAt(1, uv, 4);
    index.set([0, 3, 1]);
  } else {
    p.setX(16, .077432).setX(17, .077432);
  }
  const start = n === 5414 ? 25017 : 2301;
  p.setXYZ(first, .095, .024, -.001).setXYZ(first + 1, .095, .024, .001).setXYZ(first + 2, .095, .026, 0);
  for (let i = first; i < first + 3; i++) uv.setXY(i, .885, .734);
  index.set([first, first + 1, first + 2], start);
  g.setAttribute("position", p).setAttribute("uv", uv).setIndex(new BufferAttribute(index, 1));
  return new Mesh(g, material);
}

test("A91 front and shared rear wheels keep the original rim maps and geometry beyond the center", () => {
  const material = source(), steering = new Group();
  material.customProgramCacheKey = () => "other-finish";
  material.onBeforeCompile = shader => { shader.fragmentShader += "\n// prior finish"; };
  const rear = rim(material, 5414);
  const rims = [rim(material), rim(material, 5334), rear, rear.clone()];
  const originals = rims.map(m => m.geometry);
  for (const r of rims) steering.add(new Group().add(r));
  const restore = cleanRoadHubMarks(id, steering);
  const clean = rear.material;
  assert.notEqual(clean, material);
  assert.equal(clean.customProgramCacheKey(), "other-finish|a91-cap-disc-v2");
  for (const [i, mesh] of rims.entries()) {
    assert.equal(mesh.geometry, originals[i]);
    assert.equal(mesh.material, clean);
  }
  for (const key of ["map", "normalMap", "roughnessMap", "name", "side", "metalness", "roughness"]) assert.equal(clean[key], material[key]);
  const shader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  clean.onBeforeCompile(shader, {});
  assert.match(shader.fragmentShader, /prior finish/);
  assert.match(shader.vertexShader, /a91Disc = \(gl_VertexID < 18 && position.x > .0967\)/);
  assert.match(shader.fragmentShader, /if \(a91Disc > .5\)[\s\S]*normal = nonPerturbedNormal/);
  assert.equal(cleanRoadHubMarks(id, steering), undefined);
  let disposed = 0;
  clean.addEventListener("dispose", () => disposed++);
  for (const resource of [material, material.map, material.normalMap, rear.geometry])
    resource.addEventListener("dispose", () => assert.fail());
  restore();
  restore();
  assert.equal(disposed, 1);
  for (const r of rims) assert.equal(r.material, material);
});

test("the exact axle ray reaches the painted disc, while a 25 mm offset hits the polished bezel", () => {
  for (const n of [5336, 5334, 5414]) {
    const mesh = rim(source(), n);
    const undo = cleanRoadHubMarks(id, mesh);
    const ray = y => new Raycaster(new Vector3(1, y, 0), new Vector3(-1, 0, 0)).intersectObject(mesh)[0];
    const center = ray(0), bezel = ray(.025);
    assert.equal(center.faceIndex, 7);
    assert.ok(Math.abs(center.uv.x - .499155) < .00001 && Math.abs(center.uv.y - .385002) < .00001);
    assert.ok(Math.abs(bezel.uv.x - .885) < .00001 && Math.abs(bezel.uv.y - .734) < .00001);
    const selected = i => i < 18 && mesh.geometry.attributes.position.getX(i) > .0967;
    for (const v of ["a", "b", "c"]) {
      assert.ok(selected(center.face[v]));
      assert.ok(!selected(bezel.face[v]));
    }
    for (let i = 0; i < mesh.geometry.index.count; i++)
      assert.equal(selected(mesh.geometry.index.getX(i)), i < 42);
    undo();
  }
});

test("the cap hook runs after the trial makes the exported rim opaque, including detached driving wheels", () => {
  const material = source(), body = new Group(), steering = new Group();
  const front = rim(material), rear = rim(material, 5414);
  body.add(front);
  steering.add(new Group().add(rear));
  const restore = prepareTrialSurfaces(id, body, steering);
  for (const mesh of [front, rear]) {
    assert.equal(mesh.material.transparent, false);
    assert.match(mesh.material.customProgramCacheKey(), /a91-cap-disc-v2/);
  }
  restore();
  assert.equal(front.material, material);
  assert.equal(rear.material, material);
  assert.equal(material.transparent, true);
});

test("unrelated wheels, moved cap geometry, atlas transforms and shared spoke vertices are left intact", () => {
  for (const drift of [
    mesh => { mesh.material.name = "Rim"; },
    mesh => { mesh.material.map.offset.x = .2; },
    mesh => { mesh.material.map.channel = 1; },
    mesh => mesh.geometry.attributes.position.setX(5, .102),
    mesh => mesh.geometry.attributes.uv.setY(9, .67),
    mesh => mesh.geometry.index.setX(2301, 12),
    mesh => mesh.geometry.index.setX(21, 25),
    mesh => mesh.geometry.index.setXYZ(21, 2, 3, 4),
    mesh => mesh.geometry.addGroup(0, 300),
  ]) {
    const material = source(), mesh = rim(material);
    assert.equal(cleanRoadHubMarks("review-gr-supra-lb-silhouette", mesh), undefined);
    drift(mesh);
    assert.equal(cleanRoadHubMarks(id, mesh), undefined);
    assert.equal(mesh.material, material);
  }
});
