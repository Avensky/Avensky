import test from 'node:test';
import assert from 'node:assert/strict';
import {strandHomeBlocks,strandHomes} from '../src/worldBuilder/generation/strandHomes.mjs';

const parts=strandHomes(),blocks=strandHomeBlocks();
const byType=part=>parts.filter(p=>p.part===part);
const streets=[1240,1335,1430];
const distance=z=>Math.min(...streets.map(v=>Math.abs(z-v)));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' and '+b+' must line up');

test('Cays scenery stays repeatable and within its near and distant draw budgets',()=>{
  assert.deepEqual(strandHomes(),parts);
  assert.ok(parts.length<8500 && parts.filter(p=>!p.detail).length<3000);
  assert.ok(byType('palm').length>=36 && byType('pool').length>18);
  assert.ok(byType('ridge').length && byType('terrace').length);
  for(const p of parts){
    assert.equal(p.group,'cays');
    assert.match(p.color,/^#[\da-f]{6}$/);
    assert.ok([0,1,2].includes(p.detail));
    if(p.shape==='triangle'){
      assert.ok(p.points.length===3 && p.points.flat().every(Number.isFinite));
    }else{
      assert.ok(p.size.every(v=>Number.isFinite(v)&&v>0));
      assert.ok(p.position.every(Number.isFinite)&&Number.isFinite(p.yaw));
    }
  }
});

test('36 two-storey homes have matched footprints, two parking spaces and clear streets',()=>{
  const villas=byType('villa'),drives=byType('driveway'),doors=byType('garage');
  for(const list of [villas,drives,doors,blocks])assert.equal(list.length,36);
  for(const street of streets){
    for(const dir of [-1,1]){
      const side=blocks.filter(b=>Math.abs(b.z-street)<31 && Math.sign(b.z-street)===dir);
      assert.equal(side.length,6);
      for(const [index,block] of side.entries()){
        const i=blocks.indexOf(block),home=villas[i],drive=drives[i],door=doors[i];
        close(block.x,home.position[0]);
        close(block.z,home.position[2]);
        close(block.width,home.size[0]);
        close(block.depth,home.size[2]);
        close(Math.cos(block.yaw),dir);
        close(home.position[1]-home.size[1]/2,1.04);
        assert.ok(block.height>6 && block.height<7);
        const edge=block.x-block.width/2;
        assert.ok(edge>=29 && block.x+block.width/2<=138);
        if(index)assert.ok(edge>side[index-1].x+side[index-1].width/2+2);
        const setback=distance(block.z)-block.depth/2;
        assert.ok(setback>=10 && distance(block.z)+block.depth/2<31);
        close(distance(drive.position[2])-drive.size[2]/2,3.5);
        close(distance(drive.position[2])+drive.size[2]/2,setback);
        close(drive.position[0],door.position[0]);
        assert.ok(drive.size[0]>=6.4 && drive.size[2]>=6.4 && door.size[0]>=6);
        assert.ok(Math.abs(drive.position[1]+drive.size[1]/2-1.1)<.03);
      }
    }
  }
});

test('private docks clear the seawalls and preserve the middle of both canals',()=>{
  assert.equal(byType('pontoon').length,36);
  assert.ok(byType('boat').length>=24);
  for(const p of [...byType('pontoon'),...byType('boat')]){
    const [x,,z]=p.position;
    assert.ok(distance(z)-p.size[2]/2>32.4);
    assert.ok(x-p.size[0]/2>=29 && x+p.size[0]/2<=138);
  }
  // Test the entire outlines including bow tips, posts and upper structures.
  // The inter-street pitch is 95 m, leaving a clear 19 m fairway.
  for(const p of parts){
    if(p.shape==='triangle'){
      for(const [,,z] of p.points)assert.ok(distance(z)<38);
    }else assert.ok(distance(p.position[2])+p.size[2]/2<38);
  }
});
