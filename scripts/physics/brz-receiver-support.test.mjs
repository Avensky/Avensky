import assert from 'node:assert/strict';
import test from 'node:test';
import {substituteCandidate,supported} from './brz-receiver-support.mjs';

test('stationary recovery rays require a nearby upward surface and a nonzero travel distance',()=>{
  const hit={toi:2,y:0,normalY:1};
  assert.equal(supported(hit,0),true);
  for (const bad of [null,{...hit,toi:.01},{...hit,normalY:.7},{...hit,y:.8},{...hit,y:-.8}])
    assert.equal(supported(bad,0),false);
});

test('candidate identity alone cannot authorize a different ramp replacement',()=>{
  const receipt={revision:'f786ff72879b2acc134aae3755ae703cfd0e4f34',
    candidateId:'south-bay-i5-sr905-receiver-fit-v1',replacements:[]};
  assert.throws(()=>substituteCandidate([],receipt),{code:'ERR_ASSERTION'});
});
