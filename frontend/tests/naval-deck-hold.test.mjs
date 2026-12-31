import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { onNavalDeck } from '../src/combat/navalDeckHold.ts';
import { VehicleFlags } from '../src/store/input/protocol/inputMasks.ts';

const car = { id: 'driver', vehicle_id: 'brz', position: [0, -0.2, -100], vehicle_mask: VehicleFlags.ENGINE_ON };

test('the deck indicator follows authoritative wheel support even at the same position', () => {
  assert.equal(onNavalDeck(car), false);
  const supported = { ...car, vehicle_mask: car.vehicle_mask | VehicleFlags.DECK_HOLD };
  assert.equal(onNavalDeck(supported), true);
  assert.equal(onNavalDeck({ ...supported, vehicle_mask: VehicleFlags.BOOST }), false);
  assert.equal(onNavalDeck({ ...supported, health: { defeated: true } }), false);
});

test('missing contact data never displays deck hold', () => {
  assert.equal(onNavalDeck({ ...car, vehicle_mask: undefined }), false);
  assert.equal(onNavalDeck(null), false);
});
