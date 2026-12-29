import test from 'node:test';
import assert from 'node:assert/strict';
import { palmLane, palmX, rampStripe } from '../src/world/palmFreeDrive.ts';
import { prepareRoad } from '../src/world/regionalRoadPreparation.ts';
import { bindPalmInstallation, palmInstallations } from '../src/world/regionalSurface.ts';

test('Exit 5A keeps two separate BRZ tracks from the freeway onto westbound Palm', () => {
  const inner = palmLane("inside"), outer = palmLane("outside");
  for (const path of [inner, outer]) {
    let distance = 0;
    for (let i=1; i<path.length; i++) {
      const [x,y,z]=path[i], [px,py,pz]=path[i-1];
      const length = Math.hypot(x-px,z-pz);
      assert.ok(length > .4 && length < .7 && Math.abs(y-py)/length < .08);
      distance += length;
    }
    assert.ok(distance > 740 && distance < 760);
    assert.ok(path[0][2] < 14100 && path.at(-1)[0] === 6760);
  }
  for (const [x,,z] of inner) {
    let separation = Infinity;
    for (const [u,,v] of outer) separation = Math.min(separation, Math.hypot(u-x,v-z));
    assert.ok(separation > 3.59 && separation < 3.72, String(separation));
  }
  assert.ok(inner.at(-1)[2] < outer.at(-1)[2]);
  assert.equal(palmX(7020,14200),7020);
  assert.equal(palmX(7055,14640),7055);
  assert.equal(palmX(7014,14200),Math.fround(7009.2));
  for(let z=14175;z<14642;z++) {
    const x=rampStripe(z,0)[0];
    assert.ok(Number.isFinite(x));
    let last=-Infinity;
    for(let j=-18;j<=18;j+=.25) {
      const next=palmX(x+j,z);
      assert.ok(next>last);
      last=next;
    }
  }
});

test('Only a matching receipt can activate the runtime fit', () => {
  const manifest = {
    map_revision: '60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87',
    manifest_sha256: 'd9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f',
    collision_sha256: '3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c'
  };
  const native={...manifest, source:'regional_mixed', halted:false, exit_5a:true};
  const active=bindPalmInstallation(manifest,{native});
  assert.ok(!palmInstallations.has(manifest) && palmInstallations.has(active));
  assert.equal(active,bindPalmInstallation(active,{native}));
  for(const override of [{exit_5a:false},{halted:true},{collision_sha256:'other'}]) {
    assert.ok(!palmInstallations.has(bindPalmInstallation(active,{native:{...native,...override}})));
  }
});

test('Worker and fallback produce a widened road with edges and dashes only when active', () => {
  const surface=new ArrayBuffer(24+12*6);
  new Uint8Array(surface).set(new TextEncoder().encode('AVSURF01'));
  new Uint32Array(surface,16,2).set([4,2]);
  const vertices=[7014.4,5,14230,7020.4,5,14230,7014.8,4.9,14250,7020.8,4.9,14250];
  new Float32Array(surface,24,12).set(vertices);
  new Uint32Array(surface,72,6).set([0,2,1,1,2,3]);
  for(const [coastal,exit5a] of [[true,false],[false,true],[true,true]]) {
    const layers=prepareRoad({id:1,surface:surface.slice(0),coastal,exit5a});
    const x=layers[0].geometry.getAttribute('position').getX(0);
    if (coastal && exit5a) {
      assert.ok(x<7010);
      for(const layer of [3,4]) assert.ok(layers.some(l=>l.layer===layer));
    } else assert.equal(x,Math.fround(vertices[0]));
    for(const l of layers) l.geometry.dispose();
  }
});
