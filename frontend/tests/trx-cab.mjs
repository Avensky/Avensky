import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  Box3, BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, Raycaster, Texture, Vector3,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { fitTrxCab } from "../src/vehicles/tools/trxCab.ts";
import { fitTrxLivery } from "../src/vehicles/tools/trxLivery.ts";

test("no cab repair on unrelated, miniature or incomplete vehicles", () => {
  const root = new Group(), cab = new Group(), cap = new Group();
  assert.equal(fitTrxCab(root), undefined);
  cab.name = "RAM09_Cab";
  cap.name = "RAM09_Bulkhead";
  root.add(cab.add(cap.add(new Group(), new Group(), new Group())));
  assert.equal(fitTrxCab(root), undefined);
  assert.equal(cap.children.length, 3);
});

function checkLettering(sign, originals) {
  const [white, gold, shadow] = sign.children;
  assert.equal(shadow.name, "TRX lettering shadow");
  assert.ok(shadow.material.color.r < .05);
  for (const [mesh, width, y, offset] of [[white,.942,.966,.012], [gold,.880,.858,.007]]) {
    const g = mesh.geometry, orig = originals.get(mesh);
    for (const slot of ["position","normal"]) {
      const stripes = orig.attributes[slot].array.filter((_,i) => orig.attributes.position.getY(Math.floor(i/3)) < .8);
      assert.equal(stripes.length, 560*3);
      assert.deepEqual(g.attributes[slot].array.slice(0,stripes.length), stripes);
    }
    for (const side of [-1,1]) {
      const p = g.attributes.position, letters = [];
      for (let i = 0; i < p.count; i++) {
        if (p.getX(i)*side < 0 || p.getY(i) < .8) continue;
        letters.push([side*(.585-p.getZ(i)), p.getY(i)]);
        assert.ok(side * g.attributes.normal.getX(i) > .9);
      }
      const x = letters.map(v => v[0]);
      assert.ok(Math.abs(Math.max(...x) - Math.min(...x) - width) < 1e-6);
      assert.ok(Math.abs(Math.min(...letters.map(v => v[1])) - y) < 1e-6);
      const s = shadow.geometry.attributes.position;
      const shade = [];
      for (let i = 0; i < s.count; i++) {
        if (s.getX(i)*side > 0 && (s.getY(i) > .94) === (mesh === white)) {
          shade.push([side*(.585-s.getZ(i)), s.getY(i)]);
        }
      }
      assert.equal(shade.length, letters.length);
      letters.forEach(([u,v], i) => {
        assert.ok(Math.abs(shade[i][0]-u-offset) < 1e-6 && Math.abs(shade[i][1]-v+offset) < 1e-6);
      });
    }
  }
}

test("both TRX doors face the reader, retain the stripes and release only owned geometry", () => {
  const cab = new Group(), sign = new Group();
  sign.name = "RAM09_Livery";
  cab.add(sign);
  const body = new BoxGeometry(2,.46,1.12).translate(0,.98,.58);
  const originals = new Map();
  for (const [color, count] of [["Ceramic white",808],["Safety gold",904]]) {
    const g = new BufferGeometry(), mesh = new Mesh(g);
    const p = new Float32BufferAttribute(new Float32Array(count*3), 3);
    for (let i = 0; i < count; i++) p.setXYZ(i, i%2 ? 1 : -1, i < 560 ? .76 : 1, i/count);
    g.setAttribute("position", p);
    g.setAttribute("normal", p.clone());
    g.setIndex(Array(count*1.5).fill(0));
    mesh.material.name = "R09 | " + color;
    originals.set(mesh,g);
    sign.add(mesh);
  }
  assert.equal(fitTrxLivery(cab, body.clone().translate(0,1,0)), undefined, "no complete door surface");
  for (const [m,g] of originals) assert.equal(m.geometry,g);
  const restore = fitTrxLivery(cab,body);
  assert.ok(restore);
  assert.equal(fitTrxLivery(cab,body),undefined);
  checkLettering(sign,originals);
  restore();
  assert.equal(sign.children.length,2);
  for (const [m,g] of originals) assert.equal(m.geometry,g);
});

function checkSurface(geometry) {
  const f = geometry.index, {position, normal} = geometry.attributes;
  const point = i => new Vector3().fromBufferAttribute(position, i);
  const n = i => new Vector3().fromBufferAttribute(normal, i);
  for (let j = 0; j < f.count; j += 3) {
    const [a,b,c] = [f.getX(j), f.getX(j+1), f.getX(j+2)];
    const face = point(b).sub(point(a)).cross(point(c).sub(point(a)));
    assert.ok(face.dot(n(a).add(n(b)).add(n(c))) > 0, `collapsed or inverted face ${j/3}`);
  }
}

function checkPillars(shell, trim) {
  const pos = shell.geometry.attributes.position, f = shell.geometry.index;
  const edges = new Set();
  for (let i = 0; i < f.count; i += 3) for (let j = 0; j < 3; j++) {
    const a = f.getX(i+j), b = f.getX(i+(j+1)%3);
    edges.add(Math.min(a,b)*pos.count+Math.max(a,b));
  }
  for (const rim of [[17821,7410,7409,7411,7412,7413,7414,7415,17812],
                     [17796,51,50,52,53,54,55,56,17789]]) {
    let last;
    for (const i of rim) {
      const point = new Vector3().fromBufferAttribute(trim.geometry.attributes.position,i);
      const matches = [];
      for (let j = 0; j < pos.count; j++) {
        if (point.distanceTo(new Vector3().fromBufferAttribute(pos,j)) < 1e-6) matches.push(j);
      }
      assert.ok(matches.length, `unmatched pillar vertex ${i}`);
      if (last) assert.ok(last.some(a => matches.some(b => edges.has(
        Math.min(a,b)*pos.count+Math.max(a,b)))), `open pillar edge at ${i}`);
      last = matches;
    }
  }
}

// Run against the private staging model when mounted. Keep the source out of Git.
const file = process.env.TRX_RECOVERY_GLB;
test("W09 retained channels, closed-door seams, rear glass, rig clearance and cache lifetime", {skip: !file}, async () => {
  const bytes = await readFile(file);
  const loader = new GLTFLoader().register(() => ({
    name: "geometryOnly", loadTexture: async () => new Texture(),
  }));
  const {scene} = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
  const cap = scene.getObjectByName("RAM09_Bulkhead");
  const [shell, glass, backing] = cap.children;
  const body = scene.getObjectByName("RAM09_3_Mesh021");
  const trim = scene.getObjectByName("RAM09_6_Mesh003");
  scene.updateMatrixWorld(true);
  const originals = new Map();
  scene.traverse(o => { if (o.isMesh) originals.set(o, o.geometry); });
  const oldBacking = backing.material;
  const originalSkin = body.geometry.attributes.position.array.slice();
  const originalBounds = new Box3().setFromObject(scene, true);
  const ray = new Raycaster();
  function nearest(origin, direction) {
    ray.set(new Vector3(...origin), new Vector3(...direction));
    return ray.intersectObjects([shell, backing, body, trim, glass], false)[0]?.object;
  }
  for (const side of [-1,1]) {
    assert.equal(nearest([.005237 + side*.65,2.1,-.122], [0,-1,0]), shell);
    assert.equal(nearest([side*1.1,.604,.0435], [-side,0,0]), body);
  }
  const restore = fitTrxCab(scene);
  assert.ok(restore);
  const sign = scene.getObjectByName("RAM09_Livery");
  checkSurface(shell.geometry);
  checkSurface(backing.geometry);
  checkPillars(shell, trim);
  assert.equal(backing.material, trim.material);
  assert.equal(backing.geometry.attributes.uv.count, backing.geometry.attributes.position.count);
  for (const y of [1.403,1.849]) {
    assert.equal(nearest([0,y,-.35],[0,0,1]), backing, "rear glass seal");
  }
  checkLettering(sign,originals);
  const [white,gold,shadow] = sign.children;
  assert.equal(fitTrxCab(scene), undefined);
  assert.deepEqual(body.geometry.index.array, originals.get(body).index.array);
  assert.deepEqual(originals.get(body).attributes.position.array, originalSkin);
  assert.deepEqual(new Box3().setFromObject(scene, true), originalBounds);
  for (const side of [-1,1]) {
    for (const z of [-.21,-.18,-.12,-.08,-.02,0,.2]) {
      assert.equal(nearest([.005237 + side*.65,2.1,z], [0,-1,0]), trim, "roof stripe");
    }
    assert.equal(nearest([.005237 + side*.65,2.1,-.228], [0,-1,0]), backing, "stripe return");
    for (const y of [.56,.60,.63,.66]) {
      assert.equal(nearest([side*1.1,y,.0435], [-side,0,0]), trim, "rocker");
    }
    assert.equal(nearest([side*1.1,1.46,.0254], [-side,0,0]), trim, "post");
    assert.equal(nearest([side*1.1,1.65,-.16], [-side,0,0]), shell, "pillar");
  }
  assert.equal(nearest([0,1.60,-.4],[0,0,1]), glass);
  const bed = new Box3().setFromObject(scene.getObjectByName("towtruck_LOD0"), true);
  assert.ok(new Box3().setFromObject(cap,true).min.z - bed.max.z >= .024);
  const changes = [...originals].filter(([m,g]) => m.geometry !== g).map(([m]) => m);
  assert.deepEqual(new Set(changes), new Set([body,shell,backing,white,gold]));
  let disposed = 0;
  for (const m of [...changes,shadow]) {
    assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(m.geometry.attributes.normal.array.every(Number.isFinite));
    m.geometry.addEventListener("dispose", () => disposed++);
  }
  shadow.material.addEventListener("dispose", () => disposed++);
  restore(); restore();
  assert.equal(disposed,7);
  assert.equal(backing.material, oldBacking);
  assert.deepEqual(sign.children, [white,gold]);
  for (const [m,g] of originals) assert.equal(m.geometry,g);
  const x = body.geometry.attributes.position;
  x.setZ(12412,-.19);
  assert.equal(fitTrxCab(scene), undefined, "a changed cut must be left intact");
  for (const [m,g] of originals) assert.equal(m.geometry,g);
});
