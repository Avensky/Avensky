import assert from 'node:assert/strict';
import test from 'node:test';
import {transitionEnvelope} from './i5-sr905-transition-envelope.mjs';

test('full-footprint transition envelope begins upstream of both raised pavements',()=>{
  const report=transitionEnvelope('f786ff72879b2acc134aae3755ae703cfd0e4f34');
  assert.equal(report.connectionId,'south-bay-i5-sr905-control-v1:i5-to-sr905');
  assert.deepEqual(report.movement,[3600,4290]);
  assert.equal(report.gradeLimitPct,12);
  assert.equal(report.surfaces.length,2);
  assert.ok(report.surfaces.every(surface=>surface.overlapM2>0
    && surface.fullWidthVertices>=4));
  assert.ok(report.startsUpstreamOfReceiver);
  assert.ok(report.startBeforeLaneEndM>report.firstReceiverEntryBeforeLaneEndM);
  assert.equal(report.status,'source-envelope-needs-disposable-geometry');
});

test('a tighter grade moves the source envelope farther upstream',()=>{
  const twelve=transitionEnvelope('f786ff72879b2acc134aae3755ae703cfd0e4f34',{gradeLimitPct:12});
  const eight=transitionEnvelope('f786ff72879b2acc134aae3755ae703cfd0e4f34',{gradeLimitPct:8});
  assert.ok(eight.startBeforeLaneEndM>twelve.startBeforeLaneEndM);
  assert.throws(()=>transitionEnvelope('f786ff72879b2acc134aae3755ae703cfd0e4f34',
    {gradeLimitPct:12.1}));
});
