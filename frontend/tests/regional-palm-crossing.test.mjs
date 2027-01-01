import assert from 'node:assert/strict';
import test from 'node:test';
import plan from '../../avenlab-server/src/world/palmCrossing.json' with { type: 'json' };
import north from '../../avenlab-server/src/world/palmNorth.json' with { type: 'json' };
import { avenueLanes } from '../src/world/palmAvenue.ts';
import { crossingY, onPalmDeck, palmCrossing } from '../src/world/palmCrossing.ts';
import { bindPalmInstallation, palmCrossings } from '../src/world/regionalSurface.ts';

function elevations(geometry,x,z) {
  const hits=[], p=geometry.getAttribute("position");
  for(let i=0;i<p.count;i+=3) {
    const ax=p.getX(i), az=p.getZ(i);
    const bx=p.getX(i+1)-ax, bz=p.getZ(i+1)-az;
    const cx=p.getX(i+2)-ax, cz=p.getZ(i+2)-az;
    const det=bx*cz-bz*cx;
    if (Math.abs(det)<1e-7) continue;
    const u=((x-ax)*cz-(z-az)*cx)/det, v=(bx*(z-az)-bz*(x-ax))/det;
    if (Math.min(u,v,1-u-v)>=-1e-6) hits.push((1-u-v)*p.getY(i)+u*p.getY(i+1)+v*p.getY(i+2));
  }
  return hits;
}
test('Palm rises across two separate lower decks under the I-5 north entrance',t=>{
  const layers=palmCrossing();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const geometry=layers.find(l=>l.layer===2).geometry;
  const strips = [plan.south,plan.north,plan.low,plan.flyover,plan.lowJoin].reduce((n,r)=>n+r.length-1,0);
  const crownExtras=north.crown.length-2; // one flat strip replaced by a set of crown strips
  const deck=layers.find(l=>l.layer===7).geometry;
  assert.equal(deck.getAttribute("position").count,6*(plan.flyover.filter(([x])=>x>=6860).length-1+plan.south.length+plan.north.length-2+crownExtras));
  const count=geometry.getAttribute("position").count+deck.getAttribute("position").count;
  assert.equal(count,6*(strips+crownExtras+2*(plan.stations.length-1)));
  let last=0;
  for (let x=6936; x<=7075; ++x) {
    const z=14653.5;
    const hits=elevations(geometry,x,z);
    const top=Math.max(...hits);
    assert.ok(onPalmDeck(x,z) && Math.abs(top-(10.96+(x-6935.635)*.006))<.13 && top>=last && (!last || top-last<.04));
    last=top;
  }
  // The isolated pad has been retired from indexed sectors. Exactly one
  // continuous deck now supplies that section, including its southern edge.
  assert.ok(onPalmDeck(7010,14660));
  assert.equal(elevations(geometry,7010,14660).length,1);
  for(const x of [6526,6559,6663,6710,6846,6888,6970,7040,7111]) {
    const {wb,eb}=avenueLanes(x);
    for (const lane of [...wb,...eb].filter(l=>l.width>2.5)) {
      assert.ok(onPalmDeck(x,lane.center));
      assert.ok(elevations(geometry,x,lane.center).length>=1);
    }
  }
  assert.ok(elevations(geometry,7010,14660)[0]>11.4);
  for (const x of [7058.7,7088]) {
    const hits=[...elevations(geometry,x,14659.5),...elevations(deck,x,14659.5)];
    // Both halves meet at the crown and share one elevation.
    assert.equal(new Set(hits.map(h=>h.toFixed(3))).size,2);
    assert.ok(Math.max(...hits)-.9-Math.min(...hits)>6);
  }
  for (const [x,y,z] of [[7035,15,14659],[7047,13.6,14651.5]]) {
    assert.ok(crossingY(x,y,z,true)-.9-Math.max(...elevations(geometry,x,z))>5);
  }
  assert.equal(crossingY(7054,2.5,14633,true),2.5);
  assert.ok(crossingY(7054,5,14674,false)<2);
  assert.equal(crossingY(6990,4.1,14510,true),4.1);
  assert.ok(Math.abs(elevations(geometry,6990,14665.387)[0]-11.29)<.025);
  assert.equal(crossingY(6928,10.9,14648,true),10.9);
});

test('Crossing geometry requires the separate installed grade revision',()=>{
  const manifest={
    map_revision:'60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87',
    manifest_sha256:'d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f',
    collision_sha256:'3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c',
  };
  const native={...manifest,source:'regional_mixed',halted:false,exit_5a:true};
  const old=bindPalmInstallation(manifest,{native});
  assert.ok(!palmCrossings.has(old));
  const prior=bindPalmInstallation(old,{native:{...native,palm_crossing:1}});
  assert.ok(!palmCrossings.has(prior));
  const avenue={...native,palm_crossing:1,palm_avenue:2};
  assert.ok(!palmCrossings.has(bindPalmInstallation(old,{native:avenue})));
  const active=bindPalmInstallation(old,{native:{...avenue,palm_north:1,palm_west:1,palm_streets:1}});
  assert.ok(palmCrossings.has(active));
  assert.ok(!palmCrossings.has(bindPalmInstallation(active,{native})));
});
