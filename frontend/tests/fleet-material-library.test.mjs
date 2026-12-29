import "./driving-model-coverage.mjs";
import "./fleet-normal-coverage.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { MeshStandardMaterial, MeshBasicMaterial, Texture, LinearMipmapLinearFilter } from "three";
import { applyFleetSurface, FLEET_SURFACES, sharedFleetRoughness } from "../src/vehicles/tools/fleetMaterialLibrary.ts";
import { finishWheel, finishBareRim, clearLamp, missingWheelFinish } from "../src/vehicles/tools/fleetFinish.ts";

test("fleet role presets retain texture and UV ownership", () => {
  const map = new Texture(), normal = new Texture();
  const m = new MeshStandardMaterial({map, normalMap: normal, color: 0x112233});
  applyFleetSurface(m, "body-gloss", true);
  assert.equal(m.color.getHex(), 0x112233);
  assert.equal(m.map, map);
  assert.equal(m.normalMap, normal);
  assert.equal(m.roughness, FLEET_SURFACES["body-gloss"].roughness);
  assert.equal(m.metalness, FLEET_SURFACES["body-gloss"].metalness);
  m.dispose();
  map.dispose(); normal.dispose();
});

test("shared roughness tiles reuse one texture per role and preserve alloy bytes", () => {
  const a = sharedFleetRoughness("brushed-alloy");
  const b = sharedFleetRoughness("rubber-micrograin");
  assert.equal(a, sharedFleetRoughness("brushed-alloy"));
  assert.equal(b, sharedFleetRoughness("rubber-micrograin"));
  assert.notEqual(a,b);
  assert.equal(a.image.data.length, 64*64*4);
  assert.equal(b.image.data.length, 128*128*4);
  assert.equal(b.minFilter, LinearMipmapLinearFilter);
  assert.equal(b.generateMipmaps, true);
  for (let i=0;i<4096;i++) {
    assert.equal(a.image.data[i*4+1], 192+((i*17+(i>>6)*31)%61));
  }
});

test("legacy neutral wheel finish and lamp presets preserve repaired appearance", () => {
  const wheel = new MeshStandardMaterial();
  const rim = new MeshStandardMaterial();
  const bare = new MeshStandardMaterial({color: 0x123456});
  bare.name = "rim";
  const glass = new MeshStandardMaterial();
  const basic = new MeshBasicMaterial();
  const authored = new MeshStandardMaterial({map: new Texture()});
  authored.name = "tire";
  assert.equal(missingWheelFinish(authored, "tire"), undefined);
  finishWheel(wheel, "rubber");
  finishWheel(rim, "alloy");
  finishWheel(basic, "rubber");
  finishBareRim(bare);
  clearLamp(glass);
  assert.equal(wheel.color.getHex(), 0x1d2023);
  assert.equal(basic.color.getHex(), 0x1d2023);
  assert.equal(wheel.roughness, .88);
  assert.equal(rim.roughness, .32);
  assert.equal(rim.metalness, .78);
  assert.equal(bare.color.getHex(), 0x123456);
  assert.equal(bare.roughness, .36);
  assert.equal(rim.roughnessMap, bare.roughnessMap);
  assert.equal(glass.opacity, .14);
  assert.equal(glass.depthWrite, false);
  [wheel,rim,bare,glass,basic,authored].forEach(m=>m.dispose());
  authored.map.dispose();
});
