import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkSouthBayBlueLine, southBayBlueLine } from './south-bay-blue-line.mjs';

const map = new URL('../avenlab-server/src/assets/blocks/binational_practice_colliders.json', import.meta.url);
const { objects } = JSON.parse(readFileSync(map, 'utf8')).authored_layout;
const exit9 = object => /^south-bay-ramp-i5-sr54-1-\d+-\d+$/.test(object.id);

test('Exit 9 crosses the reserved double track above the rail envelope', () => {
  const result = checkSouthBayBlueLine(objects);
  assert.equal(result.width, 10);
  assert.ok(result.minimumClearHeight >= southBayBlueLine.clearHeight);
});
test('a missing deck and a deck below the rail envelope both fail', () => {
  assert.throws(() => checkSouthBayBlueLine(objects.filter(o => !exit9(o))), /missing/);
  const lowered = objects.map(o => exit9(o) ?
    {...o, position:[o.position[0], o.position[1]-6, o.position[2]]} : o);
  assert.throws(() => checkSouthBayBlueLine(lowered), /Insufficient Exit 9 clearance/);
});
test('the space between the dual tracks also stays clear of piers', () => {
  const pier = {id:'test-pier', piece:'bridge-support', solid:true, position:[400,0,1010], size:[1,10,1], yaw:45};
  assert.throws(() => checkSouthBayBlueLine([...objects,pier]), /test-pier/);
});
