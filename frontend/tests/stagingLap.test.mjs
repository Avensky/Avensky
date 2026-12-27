import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { physicalLeftFront, reviewedRouteDigests, routeDigest, runStagingLap } from '../src/game/qa/stagingLap.mjs';

test('the physical left front is independent of array order and wheel labels', () => {
  const position=[6,2,-3];
  const originWheels=[
    {id:'fl',center:[.9,-.1,1.25]}, {id:'rl',center:[.9,-.1,-1.25]},
    {id:'rr',center:[-.9,-.1,-1.25]}, {id:'fr',center:[-.9,-.1,1.25]},
  ];
  for(const angle of [0,.4,1.9,Math.PI,-1.57]){
    const rotation=[0,Math.sin(angle/2),0,Math.cos(angle/2)];
    const wheels=originWheels.map(({id,center:[x,y,z]})=>({id,
      center:[position[0]+x*Math.cos(angle)+z*Math.sin(angle),position[1]+y,position[2]-x*Math.sin(angle)+z*Math.cos(angle)]}));
    assert.equal(physicalLeftFront(wheels,position,rotation,'center').id,'fr');
  }
  assert.equal(physicalLeftFront(originWheels.slice(1),position,[0,0,0,1],'center'),null);
  assert.equal(physicalLeftFront(originWheels,position,[0,0,0,1],'position'),null);
});

test('unverified guide is rejected before starting a staging game session', async () => {
  const calls=[];
  const result=await runStagingLap({
    routeBytes:new TextEncoder().encode('invalid guide'),
    onJournal:value=>calls.push(value),
  });
  assert.equal(result.status,'incomplete');
  assert.match(result.error,/reviewed/);
  assert.equal(result.samples,0);
  assert.deepEqual(calls,[result]);
  assert.ok(reviewedRouteDigests.includes(routeDigest));
});

test('a second run cannot issue controls while the first is checking a guide',async () => {
  const bytes=new TextEncoder().encode('local test');
  const first=runStagingLap({routeBytes:bytes});
  await assert.rejects(runStagingLap({routeBytes:bytes}),/already running/);
  assert.equal((await first).status,'incomplete');
});
