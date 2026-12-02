import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, MeshStandardMaterial, Texture } from 'three';
import { applyFrontLacedTrim } from '../src/game/characters/frontLacedTrousers.ts';

test('only the masked front-laced cloth shares the live button dye', () => {
  const garment = new Group();
  const cloth = new MeshStandardMaterial({ map: new Texture() });
  const button = new MeshStandardMaterial({ color: '#9a797e' });
  const fabric = new Mesh(undefined, cloth);
  fabric.name = 'CLOTH_PANTS_01_FABRIC';
  const trim = new Mesh(undefined, button);
  trim.name = 'CLOTH_PANTS_01_TRIM';
  garment.add(fabric, trim);

  const legacyProgram = cloth.onBeforeCompile;
  applyFrontLacedTrim(garment);
  assert.equal(cloth.onBeforeCompile, legacyProgram);

  cloth.userData.frontLacedTrimMask = true;
  applyFrontLacedTrim(garment);
  const shader = { fragmentShader: '#include <map_fragment>', uniforms: {} };
  cloth.onBeforeCompile(shader);
  button.color.set('#4169a8');
  assert.equal(shader.uniforms.trouserTrim.value.getHexString(), '4169a8');
  assert.match(shader.fragmentShader, /1\.0 - sampledDiffuseColor\.a/);
  assert.equal(cloth.transparent, false);
});
