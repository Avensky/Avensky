import assert from 'node:assert/strict';
import { act } from 'react';

const defaultLayer = {
  outfits: 'outfits', saved: 'outfits', underwear: 'underwear',
  corsets: 'middle', tops: 'middle', bottoms: 'outer',
  footwear: 'overwear', headwear: 'overwear', bows: 'overwear',
  accessories: 'overwear', props: 'overwear',
};

export async function openApparelCategory(category, { back, click }, layer = defaultLayer[category], collection) {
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
