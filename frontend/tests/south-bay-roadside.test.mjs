import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DataTexture,ShaderLib } from 'three';
import { landSurvey } from '../src/worldBuilder/generation/landSurvey.ts';
import catalog from '../src/worldBuilder/roads/southBayRoadSections.json' with {type:'json'};
import { cityRoadPaint } from '../src/worldBuilder/scene/cityRoadPaint.ts';
import { southBayRoadside } from '../src/worldBuilder/scene/southBayRoadsideGeometry.ts';
import { bayFinish,bayBankFinish,deckFinish } from '../src/worldBuilder/scene/southBaySurface.ts';
import { surfaceShader } from '../src/worldBuilder/scene/streetSurface.ts';
import { terrainGeometry,terrainShader } from '../src/worldBuilder/scene/terrainSurface.ts';

const source=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
const {objects}=JSON.parse(readFileSync(process.env.AVENSKY_COLLIDER_MAP??source,'utf8')).authored_layout;
const roads=objects.filter(o=>catalog.sections[o.id]);
const parts=southBayRoadside(objects);
const world=(o,p)=>p.map((v,i)=>v*o.size[i]+o.position[i]);
const between=(a,b,t)=>a.map((v,i)=>v+t*(b[i]-v));
const horizontal=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);

test('the three decision gantries follow loaded approaches and clear the road beneath every face',()=>{
  const sample=landSurvey(objects.filter(o=>o.terrain?.surface==='firm'));
  assert.deepEqual(parts.boards.map(b=>b.tile).sort(),[0,0,1,2,2,3]);
  for(const {a,b} of parts.boards)for(let i=0;i<=20;i++){
    const [x,y,z]=between(a,b,i/20), clearance=y-sample(x,z);
    assert.ok(clearance>5.4 && clearance<6.3,`panel clearance ${clearance} m`);
  }
  assert.ok(parts.beams.length+parts.fine.length<2500);
  const low=southBayRoadside(objects,true);
  assert.deepEqual(low.boards,parts.boards);
  assert.equal(low.mesh.length,0);
  assert.ok(low.beams.length<parts.beams.length);
  assert.equal(southBayRoadside(objects.filter(o=>!o.id.startsWith('south-bay-'))).beams.length,0);
});

test('the two cycle fences follow both deck edges and open into the SR-54 path',()=>{
  const bikes=objects.filter(o=>bayFinish(o)==='cycle');
  const fork=bikes.find(o=>o.id.endsWith('bike-sr54-0'));
  const [a,b]=fork.terrain.points.slice(0,2).map(p=>world(fork,p));
  const length=horizontal(a,b);
  assert.ok(length>3);
  assert.equal(parts.mesh.length,bikes.reduce((n,o)=>n+o.terrain.points.length-2,0)-1);
  const middle=between(a,b,.5);
  for(const span of parts.mesh){
    assert.ok(horizontal(span.a,middle)+horizontal(span.b,middle)>horizontal(span.a,span.b)+.01);
  }
  for(const edge of [a,b])assert.ok(parts.mesh.filter(s=>Math.min(horizontal(edge,s.a),horizontal(edge,s.b))<.01).length>=2);
  assert.equal(cityRoadPaint(bikes).white.length,0);
});

test('lane guides stay clear of false stripes and parapets through the two E Street forks',()=>{
  const braided=new Set(['ramp-i5-sr54-4','ramp-sr54-i5-landing','ramp-sr54-e-street','ramp-i5-e-street',
    'ramp-e-street-signal','i5-south-2','i5-south-e-approach','i5-south-braid','i5-south-3','i5-south-taper']);
  const decks=roads.filter(o=>braided.has(catalog.sections[o.id].roadId));
  const samples=[];
  for(const o of decks){
    const {centers,offsets}=catalog.sections[o.id];
    assert.equal(o.yaw,0);
    for(const center of centers){
      let previous;
      for(const [j,offset] of offsets.entries()){
        const [a,b]=o.terrain.points.slice(2*j,2*j+2).map(p=>world(o,p));
        const guide=between(a,b,.5+center/horizontal(a,b)).map((v,k)=>v+offset[k]*o.size[k]);
        if(previous){
          const steps=Math.ceil(horizontal(previous,guide));
          for(let i=0;i<steps;i++)samples.push(between(previous,guide,i/steps));
        }
        previous=guide;
      }
    }
  }
  assert.ok(samples.length>5000);
  function clear(a,b){
    const dx=b[0]-a[0],dz=b[2]-a[2],length2=dx*dx+dz*dz;
    for(const p of samples){
      const x=p[0]-a[0],z=p[2]-a[2];
      if(Math.abs(x)>Math.abs(dx)+2 || Math.abs(z)>Math.abs(dz)+2)continue;
      const t=Math.min(1,Math.max(0,(x*dx+z*dz)/(length2||1)));
      const h=a[1]+t*(b[1]-a[1])-p[1];
      if(h>-.2 && h<2.5 && Math.hypot(x-t*dx,z-t*dz)<1.18)assert.fail(`intrusion at ${p}`);
    }
  }
  for(const {a,b} of parts.beams)clear(a,b);
  const paint=cityRoadPaint(decks);
  for(const points of [paint.white,paint.yellow]){
    assert.ok(points.length>500);
    for(let i=0;i<points.length;i+=18)clear(points.slice(i,i+3),points.slice(i+6,i+9));
  }
});

test('deck detail tracks loaded ribbon stations without moving physical vertices',()=>{
  const tile=new DataTexture();
  for(const kind of ['slab','divided','ramp','cycle']){
    const item=objects.find(o=>bayFinish(o)===kind);
    const mesh=terrainGeometry(item,'asphalt');
    const deck=mesh.getAttribute('bayDeck');
    assert.equal(deck.count,item.terrain.points.length);
    const terrain=terrainGeometry(item,'plain');
    assert.deepEqual(mesh.getAttribute('position').array,terrain.getAttribute('position').array);
    assert.deepEqual(mesh.index.array,terrain.index.array);
    terrain.dispose();
    const section=catalog.sections[item.id];
    if(section){
      assert.equal(deck.getX(0),Math.fround(section.startStation));
      assert.equal(deck.getX(deck.count-1),Math.fround(section.endStation));
    }
    const shader={...ShaderLib.standard,uniforms:{}};
    deckFinish(surfaceShader(tile,'asphalt'),kind)(shader);
    assert.match(shader.vertexShader,/vBayDeck = bayDeck/);
    assert.equal(shader.fragmentShader.includes('stripeBay'),kind==='cycle');
    assert.equal(shader.fragmentShader.includes('seamBay'),kind!=='ramp');
    assert.equal(mesh.hasAttribute('bayPaintRun'),kind!=='cycle');
    assert.equal(shader.fragmentShader.includes('studBay'),kind!=='cycle');
    if(kind!=='cycle'){
      assert.match(shader.vertexShader,/vBayRun = bayPaintRun/);
      assert.ok(shader.fragmentShader.includes(kind==='ramp'?'mod(sBay-1.5,9.)':'mod(sBay-2.,14.)'));
      assert.ok(shader.fragmentShader.includes('step(1.,edgeBay)'));
    }
    mesh.dispose();
  }
  const shore={...ShaderLib.standard,uniforms:{}};
  bayBankFinish(terrainShader(tile,'grass',false),{soil:tile,grass:tile,rock:tile})(shore);
  assert.equal(shore.uniforms.baySoil.value,tile);
  assert.match(shore.fragmentShader,/soakedBay/);
  tile.dispose();
});

test('the E Street pair uses a single reflector row at the 3.65 m divider with open merge ends',()=>{
  for(const id of ['ramp-i5-e-street','ramp-e-street-signal']){
    const panels=roads.filter(o=>catalog.sections[o.id].roadId===id);
    const last=panels.find(o=>catalog.sections[o.id].last);
    assert.ok(last,id);
    for(const panel of panels){
      assert.equal(bayFinish(panel),'ramp');
      const mesh=terrainGeometry(panel,'asphalt');
      const deck=mesh.getAttribute('bayDeck'),limits=mesh.getAttribute('bayPaintRun');
      assert.equal(limits.count,deck.count);
      for(let i=0;i<deck.count;i+=2){
        assert.equal(deck.getZ(i),Math.fround(7.3));
        assert.ok(deck.getY(i)<3.65 && deck.getY(i+1)>3.65);
        assert.equal(limits.getX(i),5);
        assert.equal(limits.getY(i),Math.fround(catalog.sections[last.id].endStation-5));
      }
      mesh.dispose();
    }
  }
});
