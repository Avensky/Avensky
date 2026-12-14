import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import {parseLayout} from '../src/worldBuilder/document/layoutDocument.ts';
import {installThreeCityViaduct, threeCityViaductRoads, viaductRoadForPiece} from '../src/worldBuilder/generation/threeCityViaduct.ts';
import {cityAsphaltTerrain} from '../src/worldBuilder/roads/threeCityStreet.ts';
import {terrainGeometry} from '../src/worldBuilder/scene/terrainSurface.ts';
import {viaductPaint} from '../src/worldBuilder/scene/threeCityViaductPaint.ts';
import {makeWorld} from './fixtures/threeCityCollisionWorld.mjs';

const layout=JSON.parse(readFileSync(new URL('../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json',import.meta.url))).authored_layout;
const decks=layout.objects.filter(o=>viaductRoadForPiece(o.id));
const roads=threeCityViaductRoads();
const worldPoint=(o,v)=>v.map((n,i)=>o.position[i]+o.size[i]*n);
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);

test('an inner four-lane loop, Downtown chord and three street approaches survive an editor save',()=>{
  assert.equal(parseLayout(layout).objects.length,layout.objects.length);
  // Compare the saved document; JSON encodes rounded negative zero as zero.
  assert.deepEqual(JSON.parse(JSON.stringify(installThreeCityViaduct(layout))),layout);
  const ring=roads.filter(o=>o.id.includes('-ring-'));
  for (const [i,r] of ring.entries()) {
    assert.deepEqual(r.points.at(-1),ring[(i+1)%ring.length].points[0]);
    for (const [x,,z] of r.points) {
      assert.ok(Math.hypot(x+25,z-30)<730,'racing deck escaped the municipal ring');
    }
  }
  const byId=suffix=>roads.find(r=>r.id==='inner-viaduct-'+suffix);
  assert.deepEqual(byId('chord').points[0],ring[4].points[0]);
  assert.deepEqual(byId('chord').points.at(-1),ring[0].points[0]);
  const approaches=[['west',4],['east',0],['gardens',1]];
  for(const [id,junction] of approaches) {
    const {points}=byId(id+'-approach');
    assert.deepEqual(points.at(-1),ring[junction].points[0]);
    assert.equal(points[0][1],points[1][1],'surface entry must be level');
    assert.equal(points.at(-1)[1],points.at(-2)[1],'deck merge must be level');
  }
  const decksByRoad=Object.groupBy(decks,d=>viaductRoadForPiece(d.id));
  for(const {id} of roads) {
    const pieces=decksByRoad[id];
    assert.ok(pieces?.length,id);
    for(let j=1;j<pieces.length;j++) {
      const a=pieces[j-1],b=pieces[j];
      for(let col=0;col<4;col++) {
        const last=worldPoint(a,a.terrain.points.at(col-4)),first=worldPoint(b,b.terrain.points[col]);
        assert.ok(Math.hypot(...last.map((v,k)=>v-first[k]))<.0001,'split deck gap '+id);
      }
    }
  }
  assert.ok(decks.every(cityAsphaltTerrain));
  const geometry=terrainGeometry(decks[0],"asphalt");
  const banks=geometry.getAttribute("streetBanks");
  assert.ok(banks && Math.abs(banks.getX(1)-.45)<.01 && Math.abs(banks.getY(1)-17.55)<.01);
  geometry.dispose();
  const paint=viaductPaint(decks);
  for(const key of ['white','yellow','concrete'])assert.ok(paint[key].length>1000 && paint[key].every(Number.isFinite));
  assert.ok(layout.objects.filter(o=>o.id.startsWith('inner-viaduct-piers-')).flatMap(o=>o.parts).length>=90);
});

test('every lane has two supported wheel tracks, a clear car body and banked shoulders in the complete city',async t=>{
  await RAPIER.init();
  const world=makeWorld(layout); t.after(()=>world.free());
  const shape=new RAPIER.Cuboid(.9,.59,2.15);
  const boxErrors=[],wheelErrors=[];
  let samples=0,maxBank=0;
  for(const deck of decks) {
    const vs=deck.terrain.points.map(p=>worldPoint(deck,p));
    for(let i=0;i<vs.length-4;i+=4) {
      const [r,l]=vs.slice(i+1,i+3),[br,bl]=vs.slice(i+5,i+7);
      const a=lerp(r,l,.5), b=lerp(br,bl,.5);
      const length=Math.hypot(b[0]-a[0],b[2]-a[2]), steps=Math.ceil(length/6);
      const yaw=Math.atan2(b[0]-a[0],b[2]-a[2]);
      const rotation={x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)};
      maxBank=Math.max(maxBank, Math.abs(l[1]-r[1])/Math.hypot(l[0]-r[0],l[2]-r[2]));
      // Interpolate on the actual collision diagonal, including the longitudinal
      // coordinate; the end sections rotate relative to one another on a curve.
      const position=(t,f)=>r.map((v,k)=>t+f<=1 ? v+t*(br[k]-v)+f*(l[k]-v) :
        bl[k]+(1-t)*(l[k]-bl[k])+(1-f)*(br[k]-bl[k]));
      for(let j=0;j<steps;j++) for (const lane of [-5.85,-1.95,1.95,5.85]) {
        const t=(j+.5)/steps, [x,y,z]=position(t,.5+lane/17.1);
        const obstacle=world.intersectionWithShape({x,y:y+1.24,z},rotation,shape);
        if(obstacle && boxErrors.length<10)boxErrors.push([deck.id,obstacle.parent().userData.id,x,y,z]);
        for(const wheel of [-.82,.82]) {
          const [x,y,z]=position(t,.5+(lane+wheel)/17.1);
          const ray=new RAPIER.Ray({x,y:y+.65,z},{x:0,y:-1,z:0});
          const hit=world.castRayAndGetNormal(ray,1.1,true);
          if((!hit || Math.abs(.65-hit.toi)>.13 || hit.normal.y<.9) && wheelErrors.length<10)
            wheelErrors.push([deck.id,x,y,z,hit?.collider.parent().userData.id,hit?.toi]);
        }
        samples++;
      }
    }
  }
  assert.deepEqual(boxErrors,[],'vehicle clearance');
  assert.deepEqual(wheelErrors,[],'continuous wheel height');
  assert.ok(samples>4400 && maxBank>.07);
});
