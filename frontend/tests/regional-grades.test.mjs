import test from 'node:test';
import assert from 'node:assert/strict';
import map from '../../avenlab-server/src/assets/blocks/binational_practice_colliders.json' with {type:'json'};
import baked from '../src/worldBuilder/generation/regionalBanks.json' with {type:'json'};
import { regionalGrades } from '../src/worldBuilder/generation/regionalGrades.mjs';

test('both interstates and the state routes follow dry grades without closing lower roads',()=>{
  const {faces,stats}=regionalGrades(map.authored_layout.objects);
  assert.deepEqual(faces,baked);
  for(const name of ['I-5','I-805','SR-54','SR-905','SR-125']){
    const r=stats[name];
    assert.ok(r.length>1000 && (r.ground+r.bank)/r.length>.7,name+' coverage');
  }
  for(const id of Object.keys(faces)){
    assert.ok(!/^south-bay-ramp-i5-sr54-[24]-|^bay-bridge-/.test(id),id);
  }
});
