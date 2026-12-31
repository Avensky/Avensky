import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { cleanRoadMarks } from "../src/vehicles/tools/roadIdentity.ts";
import { cleanTouringIdentity } from "../src/vehicles/tools/touringIdentity.ts";

const palomar = "review-bmw-m3-e46-gtr-2005";

// A two-bevel opening, cut into a panel with the released trunk's signature.
function trunk() {
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(new Float32Array(5679 * 3), 3);
  const normal = new BufferAttribute(new Float32Array(5679 * 3), 3);
  const uv = new BufferAttribute(new Float32Array(5679 * 2), 2);
  const indices = new Uint16Array(28392);
  position.setXYZ(5131, .01213, -2.062679, -.739235);
  indices.fill(5131, 3 * 8501, 3 * 8502);
  let offset = 8502 * 3;
  const ring = [5137, 5200, 5300];
  for (let layer = 0; layer < 3; layer++) {
    for (let j = 0; j < 24; j++) {
      const angle = j * Math.PI / 12, radius = (layer + 1) * .018;
      const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius;
      const i = ring[layer] + j, next = (j + 1) % 24;
      position.setXYZ(i, x, y, layer === 2 ? 0 : -.003);
      normal.setXYZ(i, 0, 0, 1);
      uv.setXY(i, .5 + x, .5 + y);
      if (layer === 2) continue;
      const outer = ring[layer + 1];
      indices.set([i, outer + j, outer + next, i, outer + next, ring[layer] + next], offset);
      offset += 6;
    }
  }
  geometry.setAttribute("position", position).setAttribute("normal", normal).setAttribute("uv", uv);
  geometry.setIndex(new BufferAttribute(indices, 1));
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ name: "m:MAT_Carpaint_Blue1" }));
  mesh.name = "mSM_RearKit_test";
  return mesh;
}

test("Palomar closes the opening with a continuous, repaintable, outward-facing trunk", () => {
  const mesh = trunk(), cached = mesh.geometry, paint = mesh.material;
  const target = new Vector3(.003, .001, 0);
  const rays = [-.7, 0, .7].map(x => {
    const offset = new Vector3(x, 0, 1);
    return new Raycaster(target.clone().add(offset), offset.negate().normalize());
  });
  for (const ray of rays) assert.equal(ray.intersectObject(mesh).length, 0);
  const undo = cleanTouringIdentity(palomar, mesh);
  assert.notEqual(mesh.geometry, cached);
  assert.equal(mesh.material, paint);
  assert.equal(mesh.geometry.index.count, cached.index.count);
  for (const ray of rays) {
    const [hit] = ray.intersectObject(mesh);
    assert.ok(hit && hit.point.distanceTo(target) < 1e-6);
    assert.ok(hit.normal.z > .999);
    assert.ok(Math.abs(hit.uv.x - .503) < 1e-6 && Math.abs(hit.uv.y - .501) < 1e-6);
  }
  undo();
  assert.equal(mesh.geometry, cached);
  assert.equal(rays[1].intersectObject(mesh).length, 0);
});

test("an unfamiliar export or broken lip is left untouched", () => {
  for (const edit of [
    g => g.attributes.position.setX(5131, .1),
    g => g.index.setX(8502 * 3 + 5, 0),
    g => g.index.setX(100, 5137),
  ]) {
    const mesh = trunk(), source = mesh.geometry;
    edit(source);
    cleanTouringIdentity(palomar, mesh);
    assert.ok(mesh.geometry === source);
  }
});

// The A90 uses the complete draw's index fingerprint for damage sockets.
// Exercise both face directions on the released draw sizes with synthetic
// annuli. The two rings are split from the same painted panel.
function a90(front) {
  const [prefix, vertices, indices, start, anchor, base] = front
    ? ["tKit6_Paint_",26183,110085,10973,7343,[0,2.158153,-.596825]]
    : ["tWing6a_Paint_",3452,15789,4885,3136,[0,-2.076166,-.808905]];
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(new Float32Array(vertices * 3),3);
  const normal = new BufferAttribute(new Float32Array(vertices * 3),3);
  const uv = new BufferAttribute(new Float32Array(vertices * 2),2);
  const index = new Uint16Array(indices);
  const center = new Vector3(...base);
  center.z -= .037;
  for (let j=0;j<40;j++) {
    const t = (front?1:-1)*Math.PI*j/20, next = (j+1)%40;
    for (let k=0;k<2;k++) {
      const v=anchor+40*k+j, x=.056*Math.sin(t)*(k ? .90 : 1), z=.037*Math.cos(t)*(k ? .90 : 1);
      position.setXYZ(v,x,center.y,center.z+z);
      normal.setXYZ(v,0,front?1:-1,0);
      uv.setXY(v,.5+x,.5+z);
    }
    index.set([anchor+j,anchor+next,anchor+40+next,anchor+j,anchor+40+next,anchor+40+j],3*start+6*j);
  }
  geometry.setAttribute("position",position).setAttribute("normal",normal).setAttribute("uv",uv);
  geometry.setIndex(new BufferAttribute(index,1));
  const mesh = new Mesh(geometry,new MeshStandardMaterial({name:"t:Toyota_GRSupraTNR6_2020PaintTNR_Material1"}));
  mesh.name=prefix+"test";
  return {mesh,center};
}

test("A90 closes both painted sockets without changing a single index or the cached body",()=>{
  for(const front of [true,false]) {
    const {mesh,center}=a90(front), original=mesh.geometry;
    const rays=[-.4,0,.4].map(angle=>{
      const v=new Vector3(angle,front?1:-1,.1);
      return new Raycaster(center.clone().add(new Vector3(.003,0,.002)).add(v),v.normalize().negate());
    });
    for(const ray of rays) assert.equal(ray.intersectObject(mesh).length,0);
    const undo=cleanRoadMarks(mesh,"supra");
    assert.notEqual(mesh.geometry,original);
    assert.deepEqual(mesh.geometry.index.array,original.index.array);
    for(const ray of rays) assert.ok(ray.intersectObject(mesh).length);
    undo();
    assert.equal(mesh.geometry,original);
    assert.equal(rays[1].intersectObject(mesh).length,0);
  }
});

test("A90 matches the split skin normals, UVs and crown on a non-planar hood", () => {
  const {mesh,center} = a90(true), source = mesh.geometry;
  const {position, normal, uv} = source.attributes;
  const rim = 7343, panel = 50;
  for (let i = 0; i < 40; i++) {
    const x = position.getX(rim+i), z = position.getZ(rim+i) - center.z;
    position.setY(rim+i,center.y - x*x);
    for (const scale of [1,1.25]) {
      const id = panel+i+(scale === 1 ? 0 : 40);
      position.setXYZ(id,x*scale,center.y - (x*scale)**2,center.z + z*scale);
      const n = new Vector3(2*x*scale,1,0).normalize();
      normal.setXYZ(id,n.x,n.y,n.z);
      uv.setXY(id,.32+x*scale,.75+z*scale);
    }
    const a = panel+i, b = panel+(i+1)%40;
    source.index.array.set([a,a+40,b+40,a,b+40,b],6*i);
  }
  const undo = cleanRoadMarks(mesh,"supra");
  const repaired = mesh.geometry.attributes;
  for (let i = 0; i < 40; i++) {
    for (const attr of ["normal","uv"]) {
      for (let k = 0; k < repaired[attr].itemSize; k++)
        assert.equal(repaired[attr].getComponent(rim+i,k),source.attributes[attr].getComponent(panel+i,k));
    }
  }
  assert.ok(new Vector3().fromBufferAttribute(repaired.position,rim+40).distanceTo(center) < 1e-6);
  assert.ok(Math.abs(repaired.uv.getX(rim+40) - .32) < 1e-6);
  assert.ok(Math.abs(repaired.uv.getY(rim+40) - .75) < 1e-6);
  assert.ok(repaired.normal.getY(rim+40) > .999);
  assert.deepEqual(mesh.geometry.index.array,source.index.array);
  assert.equal(normal.getX(rim+10),0);
  undo();
  assert.equal(mesh.geometry,source);
});

function checkA90Seam(source, repaired, indices) {
  const strip = new Set(indices);
  const {position, normal, uv} = source.attributes;
  const {position: p, normal: n, uv: tex} = repaired.attributes;
  const point = (attr,v) => new Vector3().fromBufferAttribute(attr,v);
  const rim = [...strip].filter(v => point(position,v).equals(point(p,v)));
  assert.equal(rim.length,40);
  const mean = new Vector3();
  let u = 0, w = 0, joined = 0;
  const d = new Vector3();
  for (const v of rim) {
    const at = point(p,v), dir = point(n,v);
    mean.add(dir);
    u += tex.getX(v);
    w += tex.getY(v);
    // The two sides can have independent indices at the same position.
    let matches = false, smooth = false;
    for (let i = 0; i < position.count; i++) {
      if (strip.has(i) || d.fromBufferAttribute(position,i).distanceToSquared(at) > .00025**2) continue;
      if (d.fromBufferAttribute(normal,i).dot(dir) <= .5) continue;
      matches = true;
      if (d.distanceTo(dir) < 1e-5 && Math.abs(uv.getX(i)-tex.getX(v)) < 1e-5 &&
          Math.abs(uv.getY(i)-tex.getY(v)) < 1e-5) smooth = true;
    }
    if (matches) {
      assert.ok(smooth,"panel and fan disagree at a split paint seam");
      joined++;
    }
  }
  mean.normalize();
  assert.ok(joined || rim.some(v => point(n,v).distanceTo(mean) > .001), "flat or disconnected fan");
  for (const v of strip) if (!rim.includes(v)) {
    assert.ok(point(n,v).distanceTo(mean) < 1e-5);
    assert.ok(Math.abs(tex.getX(v) - u/rim.length) < 1e-5);
    assert.ok(Math.abs(tex.getY(v) - w/rim.length) < 1e-5);
  }
}

test("GR Supra sheds both raised badge surrounds without changing damage indices", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("supra"), import.meta.url));
  if (bytes.toString("ascii", 0, 4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1")
    return t.skip("GR Supra asset unavailable");
  const { scene } = await loadVehicleGeometry(bytes);
  const meshes = scene.getObjectsByProperty("isMesh", true);
  const panels = [
    ["tKit6_Paint_", 10973, 11053],
    ["tWing6a_Paint_", 4885, 4965],
    ["tKit6_Coloured_", 17601, 17841],
    ["tKit6_Coloured_", 25937, 26177],
  ].map(([prefix, start, end]) => {
    const mesh = meshes.find(m => m.name.startsWith(prefix));
    return { mesh, source: mesh.geometry, start, end };
  });
  const undo = cleanRoadMarks(scene, "supra");
  for (const { mesh, source, start, end } of panels) {
    const indices = source.index.array.slice(start * 3, end * 3);
    const points = g => new Set(Array.from(indices, v => g.attributes.position.getX(v)));
    assert.ok(points(source).size > 1);
    if (mesh.name.startsWith("tKit6_Coloured_")) assert.equal(points(mesh.geometry).size, 1);
    else {
      assert.notEqual(mesh.geometry, source);
      assert.ok(points(mesh.geometry).size > 1);
      const p = mesh.geometry.attributes.position;
      const coordinates = new Set(Array.from(indices, v => [p.getX(v), p.getY(v), p.getZ(v)].join()));
      assert.equal(coordinates.size, 41);
      checkA90Seam(source,mesh.geometry,indices);
    }
    assert.deepEqual(mesh.geometry.index.array, source.index.array);
  }
  undo();
  for (const { mesh, source } of panels) assert.ok(mesh.geometry === source);
});
