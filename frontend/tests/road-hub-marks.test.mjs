import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshPhysicalMaterial, ShaderLib, Texture } from "three";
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
  for (let k = 0; k < 76; k++) {
    const angle = 2 * Math.PI * k / 76;
    p.setXYZ(first + k, .095, .025 * Math.sin(angle), .025 * Math.cos(angle));
    uv.setXY(first + k, .8845 + .0295 * Math.sin(angle), .7341 + .0295 * Math.cos(angle));
  }
  const index = new Uint16Array(n === 5414 ? 26790 : 26580);
  const start = n === 5414 ? 25017 : 2301;
  for (let i = 0; i < 318; i++) index[start + i] = first + i % 76;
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
  assert.equal(clean.customProgramCacheKey(), "other-finish|a91-plain-cap");
  for (const [i, mesh] of rims.entries()) {
    assert.equal(mesh.geometry, originals[i]);
    assert.equal(mesh.material, clean);
  }
  for (const key of ["map", "normalMap", "roughnessMap", "name", "side", "metalness", "roughness"]) assert.equal(clean[key], material[key]);
  const shader = { fragmentShader: ShaderLib.physical.fragmentShader };
  clean.onBeforeCompile(shader, {});
  assert.match(shader.fragmentShader, /prior finish/);
  assert.match(shader.fragmentShader, /#include <normal_fragment_maps>[\s\S]*vMapUv.x > 0.854[\s\S]*normal = nonPerturbedNormal/);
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

test("the cap hook runs after the trial makes the exported rim opaque, including detached driving wheels", () => {
  const material = source(), body = new Group(), steering = new Group();
  const front = rim(material), rear = rim(material, 5414);
  body.add(front);
  steering.add(new Group().add(rear));
  const restore = prepareTrialSurfaces(id, body, steering);
  for (const mesh of [front, rear]) {
    assert.equal(mesh.material.transparent, false);
    assert.match(mesh.material.customProgramCacheKey(), /a91-plain-cap/);
  }
  restore();
  assert.equal(front.material, material);
  assert.equal(rear.material, material);
  assert.equal(material.transparent, true);
});

test("unrelated wheels, moved cap geometry, atlas transforms and overlapping spoke UVs are left intact", () => {
  for (const drift of [
    mesh => { mesh.material.name = "Rim"; },
    mesh => { mesh.material.map.offset.x = .2; },
    mesh => { mesh.material.map.channel = 1; },
    mesh => mesh.geometry.attributes.position.setX(880, .102),
    mesh => mesh.geometry.attributes.uv.setY(880, .67),
    mesh => mesh.geometry.index.setX(2301, 12),
    mesh => {
      // An unrelated triangle can cross the cap even when none of its vertices lie inside.
      mesh.geometry.attributes.uv.setXY(0,.80,.71).setXY(1,.96,.71).setXY(2,.91,.82);
      mesh.geometry.index.setXYZ(0, 0, 1, 2);
    },
    mesh => mesh.geometry.addGroup(0, 300),
  ]) {
    const material = source(), mesh = rim(material);
    assert.equal(cleanRoadHubMarks("review-gr-supra-lb-silhouette", mesh), undefined);
    drift(mesh);
    assert.equal(cleanRoadHubMarks(id, mesh), undefined);
    assert.equal(mesh.material, material);
  }
});
