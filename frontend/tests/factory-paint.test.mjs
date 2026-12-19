import test from 'node:test';
import assert from 'node:assert/strict';
import { factoryBooks, palettesFor, factoryMatch } from '../src/vehicles/cosmetics/factoryPaint.ts';
import { isPaintFinish } from '../src/vehicles/cosmetics/paintFinishes.ts';
import { UI_THEMES } from '../src/theme/catalog.ts';
import { GARAGE_LIGHT_COLORS } from '../src/theme/garageLighting.ts';

test('model-scoped factory IDs preserve leading zeros and match the saved appearance recipe', () => {
  for (const { key, colors, sources } of factoryBooks) {
    const seen = new Set();
    assert.ok(sources.length && sources.every((url) => new URL(url).protocol === 'https:'));
    for (const paint of colors) {
      assert.match(paint.code, /^\S+$/);
      assert.ok(!seen.has(paint.code));
      seen.add(paint.code);
      assert.match(paint.body, /^#[a-f0-9]{6}$/);
      assert.ok(isPaintFinish(paint.finish) && paint.metallic >= 0 && paint.metallic <= 1);
      assert.equal(factoryMatch(key, { ...paint, skin: 'factory' })?.code, paint.code);
      assert.equal(factoryMatch(key, { ...paint, skin: 'limited' }), undefined);
      assert.equal(factoryMatch(key, { ...paint, skin: 'factory', finish: 'satin' }), undefined);
    }
  }
  assert.equal(palettesFor('ae86')[0].colors[0].code, '041');
  assert.equal(palettesFor('enforcer')[0].colors.length, 0);
  assert.equal(palettesFor('timecar')[0].colors.length, 0);
  assert.deepEqual(palettesFor('unrecognized'), []);
});
test('BRZ supports FR-S paints with separate model names and matching shared recipes', () => {
  const [subaru, scion] = palettesFor('brz');
  assert.equal(scion.key, 'frs');
  for (const paint of scion.colors) {
    assert.equal(factoryMatch('brz', { ...paint, skin: 'factory' })?.code, paint.code);
    const other = subaru.colors.find((p) => p.code === paint.code);
    if (other) {
      assert.notEqual(other.name, paint.name);
      assert.equal(other.body, paint.body);
      assert.equal(other.finish, paint.finish);
    }
  }
});
test('black themes have distinct accents and corresponding garage lights', () => {
  const variants = ['black', 'black-carbon', 'black-red', 'black-ice'];
  assert.equal(new Set(variants.map((key) => UI_THEMES[key].accent)).size, 4);
  for (const key of variants) {
    assert.equal(UI_THEMES[key].scheme, 'dark');
    assert.equal(GARAGE_LIGHT_COLORS[key], UI_THEMES[key]['scene-tint']);
  }
});
