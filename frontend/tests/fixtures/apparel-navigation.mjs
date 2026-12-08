import assert from 'node:assert/strict';
import { act } from 'react';

const defaultLayer = {
  outfits: 'outfits', saved: 'outfits', underwear: 'underwear',
  corsets: 'middle', tops: 'middle', bottoms: 'outer',
  footwear: 'overwear',
};

const accessoryCategories = new Set(['headwear', 'bows', 'glasses', 'harnesses', 'belts', 'ties', 'mantles', 'pouches', 'bracers', 'props']);

export async function openApparelCategory(category, { back, click, showSection }, layer = defaultLayer[category], collection) {
  const accessories = accessoryCategories.has(category);
  const section = accessories ? 'accessories' : 'apparel';
  if (!document.querySelector(`[data-dressing-section="${section}"]`)) await showSection(section);
  if (accessories) {
    for (let depth = 0; document.querySelector('[aria-label="Accessory categories"]')?.hidden; depth++) {
      assert(depth < 6, 'Accessories Back reaches the category tiles');
      await back();
    }
    await click(`[data-category="${category}"]`);
    if (collection) await click(`[data-collection="${collection}"]`);
    assert.equal(document.querySelector('.dressing-catalog')?.hidden, false);
    return;
  }
  for (let depth = 0; !document.querySelector('[data-apparel-entry]'); depth++) {
    assert(depth < 6, 'Apparel Back reaches the layer tiles');
    await back();
  }
  await click(`[data-apparel-entry="${layer}"]`);
  const selector = `[data-category="${category}"]`;
  const group = collection && `[data-collection="${collection}"]`;
  if (group && document.querySelector(group)) await click(group);
  else if (document.querySelector(selector)) {
    await click(selector);
    if (group) await click(group);
  }
  assert.equal(document.querySelector('.dressing-catalog')?.hidden, false, `${layer} opens ${category}`);
}

export function colorChannel(label) {
  return [...document.querySelectorAll('[data-color-channel]')].find(button => button.textContent.trim() === label);
}

export async function selectColorChannel(label) {
  const button = colorChannel(label);
  assert(button, `Color offers the ${label} channel`);
  await act(async () => button.click());
}
