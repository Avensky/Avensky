import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {createServer} from "vite";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {BoxGeometry, Group, Mesh, MeshStandardMaterial, RepeatWrapping, Texture} from "three";
import {retainMallTextures, releaseMallScene} from "../src/worldBuilder/models/shoppingMallTextures.ts";
import {
  SHOPPING_MALL_ID, readMallDescriptor, decodeMallCollision, verifyMallBytes,
  mallActiveChunks, mallChunkDistanceSquared, mallTexturePath, assertShoppingMallReady,
} from "../src/worldBuilder/models/shoppingMallCatalog.ts";

const hash = "a".repeat(64);
const prefix = "/models/world/shopping-mall/";
function fixture() {
  const bounds = {min:[-5,0,-5], max:[5,10,5]};
  const chunks = [
    {id:"shell", url:prefix+"shell.glb", sha256:hash, size:100, bounds, role:"shell"},
    {id:"store", url:prefix+"store.glb", sha256:"b".repeat(64), size:100, bounds:{min:[20,0,0],max:[25,5,5]}, role:"interior"},
    {id:"far", url:prefix+"far.glb", sha256:"c".repeat(64), size:100, bounds:{min:[100,0,0],max:[105,5,5]}},
  ];
  const descriptor = {
    format:"avensky-shopping-mall-catalog", version:1, ready:false,
    collision:{url:prefix+"shopping-mall-colliders.v1.bin", sha256:hash, size:100},
    assets:[{id:SHOPPING_MALL_ID, label:"Shopping mall", source_scale:1, origin:[0,0,0], size:[10,10,10],
      bounds, chunks, textures:[], lods:[{url:chunks[0].url,sha256:hash,lod:0}]}],
  };
  const mesh = role => ({role, vertices:[[0,0,0],[1,0,0],[0,0,1]], indices:[[0,1,2]]});
  const collision = {
    format:"avensky-shopping-mall-collision", version:1,
    assets:[{id:SHOPPING_MALL_ID, size:[10,10,10], lods:[{sha256:hash}], colliders:[mesh("floor"),mesh("walls"),mesh("roof")]}],
  };
  return {descriptor,collision};
}

test("public mall metadata registers only one source-bound prefab without vendor triangles", () => {
  const {descriptor} = fixture();
  assert.equal(readMallDescriptor(descriptor), descriptor);
  const privateData = structuredClone(descriptor);
  privateData.assets[0].colliders = [{vertices:[[0,0,0]]}];
  assert.throws(() => readMallDescriptor(privateData), /vendor triangles/);
  const noShell = structuredClone(descriptor);
  delete noShell.assets[0].chunks[0].role;
  assert.throws(() => readMallDescriptor(noShell), /mandatory shell/);
  const wrongSource = structuredClone(descriptor);
  wrongSource.assets[0].lods[0].sha256 = "d".repeat(64);
  assert.throws(() => readMallDescriptor(wrongSource), /mandatory shell/);
  assert.throws(() => readMallDescriptor({format:descriptor.format,version:1,ready:true,collision:null,assets:[]}), /empty catalog/);
});

test("only registered shared JPEGs can resolve through the private asset gateway", () => {
  const texture = {url:prefix+"texture-"+hash+".jpg",sha256:hash,size:1024};
  const {descriptor} = fixture();
  descriptor.assets[0].textures.push(texture);
  assert.equal(readMallDescriptor(descriptor),descriptor);
  assert.equal(mallTexturePath(texture.url,[texture]),texture.url);
  assert.equal(mallTexturePath(texture.url.slice(prefix.length),[texture]),texture.url);
  for (const url of ["https://example.invalid/texture.jpg", "../texture.jpg", "texture-unregistered.jpg", "data:image/jpeg;base64,AAAA"])
    assert.throws(() => mallTexturePath(url,[texture]), /unregistered/);
  descriptor.assets[0].textures.push(texture);
  assert.throws(() => readMallDescriptor(descriptor), /shared texture identity/);
});

test("private mall collision is accepted only for the exact model revision and complete valid surfaces", () => {
  const {descriptor,collision} = fixture();
  const parsed = decodeMallCollision(collision, descriptor);
  assert.equal(parsed.length, 3);
  for (const change of [
    value => { value.assets[0].lods[0].sha256 = "d".repeat(64); },
    value => { value.assets[0].size[1] = 11; },
    value => { value.assets[0].colliders.pop(); },
    value => { value.assets[0].colliders[0].vertices[0][0] = Infinity; },
    value => { value.assets[0].colliders[0].vertices[0][0] = 50; },
    value => { value.assets[0].colliders[0].indices[0][0] = 99; },
    value => { value.assets[0].colliders[0].indices[0] = [0,0,1]; },
  ]) {
    const bad = structuredClone(collision); change(bad);
    assert.throws(() => decodeMallCollision(bad, descriptor));
  }
});

test("complete private bytes are digest checked before collision or visual parsing", async () => {
  const bytes = new TextEncoder().encode("synthetic mall test fixture");
  const expected = {url:prefix+"fixture.bin", size:bytes.byteLength, sha256:createHash("sha256").update(bytes).digest("hex")};
  await verifyMallBytes(bytes.buffer, expected);
  await assert.rejects(verifyMallBytes(bytes.buffer, {...expected,size:expected.size+1}), /byte count/);
  const altered = bytes.slice(); altered[0] ^= 1;
  await assert.rejects(verifyMallBytes(altered.buffer, expected), /digest/);
});

test("room streaming retains the mandatory shell and leaves collision stable across camera distances", () => {
  const {descriptor,collision} = fixture();
  const chunks = descriptor.assets[0].chunks;
  const before = structuredClone(collision);
  assert.deepEqual(mallActiveChunks(chunks,[0,2,0],30,new Set()),["shell","store"]);
  assert.deepEqual(mallActiveChunks(chunks,[70,2,0],30,new Set()),["shell","far"]);
  assert.deepEqual(mallActiveChunks(chunks,[70,2,0],30,new Set(["store"])),["shell","store","far"]);
  assert.deepEqual(mallActiveChunks(chunks,[500,100,500],30,new Set()),["shell"]);
  assert.equal(mallChunkDistanceSquared([0,2,0],chunks[0].bounds),0);
  assert.deepEqual(collision,before);
});

test("rooms share image allocations without sharing sampler settings or closing a live neighbor", () => {
  let closedFirst = 0, closedSecond = 0;
  const first = new Texture({close:() => closedFirst++});
  const second = new Texture({close:() => closedSecond++});
  second.wrapS = RepeatWrapping;
  const room = texture => {
    const scene = new Group();
    scene.add(new Mesh(new BoxGeometry(),new MeshStandardMaterial({map:texture})));
    return scene;
  };
  const a = room(first), b = room(second);
  retainMallTextures(a, () => "synthetic-image");
  retainMallTextures(b, () => "synthetic-image");
  assert.equal(first.source,second.source);
  assert.notEqual(first.wrapS,second.wrapS);
  assert.equal(closedSecond,1,"redundant decoded bitmap is released after source sharing");
  releaseMallScene(a);
  assert.equal(closedFirst,0,"neighbor still owns the canonical bitmap");
  releaseMallScene(b);
  assert.equal(closedFirst,1);
});

test("cached mall references cannot bypass placement or test readiness", () => {
  const objects = [{model:{asset:SHOPPING_MALL_ID}}];
  assert.throws(() => assertShoppingMallReady(objects,false), /not ready/);
  assert.doesNotThrow(() => assertShoppingMallReady(objects,true));
  assert.doesNotThrow(() => assertShoppingMallReady([{model:{asset:"selection_garage"}}],false));
});

test("mall plan geometry stays bounded by room chunks and never expands collision triangles into SVG", async () => {
  const vite = await createServer({root:fileURLToPath(new URL("..",import.meta.url)),configFile:false,
    server:{middlewareMode:true},esbuild:{jsx:"automatic"},optimizeDeps:{noDiscovery:true}});
  try {
    const {ShoppingMallPlan} = await vite.ssrLoadModule("/src/worldBuilder/models/ShoppingMallPlan.tsx");
    const asset = fixture().descriptor.assets[0];
    Object.defineProperty(asset,"colliders",{get:() => {throw Error("Plan must not read private triangles");}});
    const item = {position:[20,3,40],size:[20,10,5],yaw:90,solid:true,
      model:{visible:{floor:true,walls:true,roof:true,details:true}}};
    const draw = collisionOnly => renderToStaticMarkup(createElement("svg",{},createElement(ShoppingMallPlan,{asset,item,ghost:false,collisionOnly})));
    const plan = draw(false);
    assert.equal((plan.match(/<rect/g)??[]).length,asset.chunks.length);
    assert.ok(plan.length < 3000);
    assert.match(plan,/translate\(20 40\) rotate\(-90\) scale\(2 0.5\)/);
    const collision = draw(true);
    assert.match(collision,/3D collision detail/);
    assert.doesNotMatch(collision,/<rect|<path/);
  } finally {await vite.close();}
});
