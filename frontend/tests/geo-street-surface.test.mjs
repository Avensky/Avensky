import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Box3, DataTexture, Frustum, Matrix4, MeshStandardMaterial, PerspectiveCamera, ShaderLib, Texture, Vector3 } from "three";
import { streetFinish, surfaceShader } from "../src/worldBuilder/scene/streetSurface.ts";
import { reflectionDecks, visibleWetDeck } from "../src/world/props/streetReflection.ts";

const {objects} = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json", import.meta.url))).authored_layout;

test("every surveyed street and sidewalk selects its material even after the layout ID changes", () => {
  const roads = objects.filter(o => o.piece === "excavated-road");
  const walks = objects.filter(o => o.piece === "sidewalk");
  assert.ok(roads.length > 800 && walks.length > 200);
  for (const road of roads) assert.equal(streetFinish({...road,id:"my-saved-road"}),"asphalt");
  for (const walk of walks) assert.equal(streetFinish({...walk,id:"my-saved-walk"}),"concrete");
});

test("portable excavation and fitted tunnel floors keep their batching, including district finish overrides", () => {
  const floor = {id: "route-1-0-floor", piece: "excavated-road"};
  assert.equal(streetFinish(floor), undefined);
  assert.equal(streetFinish({...floor, id: "renamed-tunnel-0-floor"}), undefined);
  assert.equal(streetFinish({...floor, id: "regional-tunnel-0-floor"}), "asphalt");
});

test("asphalt accepts the packed city scan, the transit material or the procedural fallback", () => {
  const tile = new DataTexture(), scan = new Texture();
  const photo = new MeshStandardMaterial({map: new Texture(), normalMap: new Texture(), roughnessMap: new Texture()});
  function prepare(optionalArt, publicScan) {
    const shader = {...ShaderLib.standard, uniforms: {}};
    surfaceShader(tile, "asphalt", optionalArt, publicScan)(shader);
    return shader;
  }
  const packed = prepare(undefined, scan);
  assert.equal(packed.uniforms.streetScan.value, scan);
  assert.equal(packed.uniforms.streetGrain.value, tile);
  const transit = prepare(photo, scan);
  assert.equal(transit.uniforms.asphaltAlbedo.value, photo.map);
  assert.equal(transit.uniforms.asphaltNormal.value, photo.normalMap);
  assert.equal(transit.uniforms.asphaltRoughness.value, photo.roughnessMap);
  assert.equal(transit.uniforms.streetScan, undefined);
  const fallback = prepare(undefined, null);
  assert.deepEqual(Object.keys(fallback.uniforms), ["streetGrain"]);
});

function view(eye, target) {
  const camera = new PerspectiveCamera(50, 1.5, .1, 900);
  camera.position.copy(eye);
  camera.lookAt(...target);
  camera.updateMatrixWorld();
  return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
}

test("the street reflection follows a rotated, graded slab and excludes paint", () => {
  const item={id:"slope",piece:"excavated-road",position:[0,5,0],size:[20,2,8],yaw:90};
  const part={shape:"box",position:[0,.5,0],size:[1,1,1],rise:2,solid:true};
  const decks=reflectionDecks([{item,part},{item,part:{...part,solid:false}}]);
  assert.equal(decks.length,1);
  const {plane,box}=decks[0];
  assert.ok(box instanceof Box3);
  assert.ok(Math.abs(plane.distanceToPoint(new Vector3(0,9,-10))) < 1e-9);
  assert.ok(Math.abs(plane.distanceToPoint(new Vector3(0,5,10))) < 1e-9);
  const eye=new Vector3(1,10,3);
  assert.equal(visibleWetDeck(decks,eye,view(eye,[0,5,-4])),decks[0]);
  assert.equal(visibleWetDeck(decks,eye,view(eye,[0,5,-4]),new Set(["slope"])),undefined);
  for (const [position,target] of [[[2,4,0],[0,2,-4]],[[150,10,0],[0,5,0]],[[1,30,0],[0,4,0]],[[1,10,25],[1,10,50]]]) {
    const out=new Vector3(...position);
    assert.equal(visibleWetDeck(decks,out,view(out,target)),undefined);
  }
});
