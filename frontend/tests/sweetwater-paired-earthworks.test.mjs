import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import source from '../src/worldBuilder/generation/southBayCorridors.json' with {type:'json'};
import {installSweetwater} from '../src/worldBuilder/generation/sweetwaterBanks.mjs';
import {raiseSweetwaterRoadSource} from '../src/worldBuilder/generation/southBayRiverCrossings.mjs';
import {applyEStreetBraid} from '../src/worldBuilder/generation/southBayEStreet.mjs';
import {applyJStreetCrossing} from '../src/worldBuilder/generation/southBayJStreet.mjs';
import {applyHStreetCrossing} from '../src/worldBuilder/generation/southBayHStreet.mjs';
import {roundedGradeRows,sweetwaterGround} from '../src/worldBuilder/generation/sweetwaterGround.mjs';
import {terrainPatch,validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';
import {landSurvey,terrainFaces} from '../src/worldBuilder/generation/landSurvey.ts';

const geometry=installSweetwater(raiseSweetwaterRoadSource(applyJStreetCrossing(applyEStreetBraid(applyHStreetCrossing(source)))));
const byId=new Map(geometry.roads.map(r=>[r.id,r]));
const upper='ramp-i5-sr54-4',lower='ramp-i5-sr54-2',landing='ramp-sr54-i5-landing';
const east='sr54-east-1',feeder='ramp-i5-sr54-1';
const installed=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
const {objects}=JSON.parse(readFileSync(installed,'utf8')).authored_layout;
const cross=(a,b,p)=>(b[0]-a[0])*(p[2]-a[2])-(b[2]-a[2])*(p[0]-a[0]);
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
// Exact overlap of both pavement edges (not only a centreline sample).
function faces(objects){
  return [...terrainFaces(objects)].filter(t=>Math.abs(cross(...t))>1e-8).map(t=>{
    if(cross(...t)<0)t.reverse();
    return {t,box:[Math.min(...t.map(p=>p[0])),Math.min(...t.map(p=>p[2])),
      Math.max(...t.map(p=>p[0])),Math.max(...t.map(p=>p[2]))]};
  });
}
function overlap(a,b){
  let area=0,min=Infinity,max=-Infinity;
  for(const {t,box} of a)for(const {t:u,box:v} of b){
    if(v[0]>=box[2]||v[1]>=box[3]||box[0]>=v[2]||box[1]>=v[3])continue;
    let poly=t.slice();
    for(let i=0;i<3&&poly.length;i++){
      const p=u[i],q=u[(i+1)%3];let w=poly.at(-1),dw=cross(p,q,w),out=[];
      for(const z of poly){const dz=cross(p,q,z);
        if((dw>=0)!==(dz>=0))out.push(mix(w,z,dw/(dw-dz)));
        if(dz>=0)out.push(z);w=z;dw=dz;
      }poly=out;
    }
    if(poly.length<3)continue;
    const pa=Math.abs(poly.reduce((s,p,i)=>s+p[0]*poly[(i+1)%poly.length][2]-p[2]*poly[(i+1)%poly.length][0],0))/2;
    if(pa<1e-7)continue;area+=pa;
    const det=cross(...u),[p,q,r]=u;
    for(const x of poly){
      const y=p[1]+((q[1]-p[1])*cross(p,x,r)+(r[1]-p[1])*cross(p,q,x))/det;
      min=Math.min(min,x[1]-y);max=Math.max(max,x[1]-y);
    }
  }
  return {area,min,max};
}
function deck(road){
  const all=road.rows.map(row=>[-row[6],row[7]].map(d=>[row[0]+d*row[3],row[1],row[2]+d*row[4]]));
  const out=[];
  // Use source rows, prior to native simplification. This is a preflight,
  // not a replacement for the actual packed collider replay.
  for(let i=0;i<all.length-1;i+=31){
    const end=Math.min(i+31,all.length-1);
    const o=terrainPatch('south-bay-'+road.id+'-'+i+'-'+end,road.name,all.slice(i,end+1),'#515961','terrain-grid','firm');
    o.terrain.traffic='one-way';
    out.push(o);
  }
  return out;
}

test('paired sweeps retain full lanes, broad curves and independent crest levels',()=>{
  for(const id of [upper,lower]){
    const r=byId.get(id),rows=r.rows.slice(1,-1);
    assert.equal(r.lanes.forward,2);
    assert.equal(r.lanes.backward,0);
    assert.ok(rows.every(p=>p[6]>=6.65-1e-6&&p[7]>=6.65-1e-6));
    for(let i=1;i<rows.length;i++){
      const a=rows[i-1],b=rows[i],run=Math.hypot(a[0]-b[0],a[2]-b[2]);
      const turn=Math.acos(Math.max(-1,Math.min(1,a[3]*b[3]+a[4]*b[4])));
      assert.ok(turn/run<=1/90,id+' too tight');
      assert.ok(Math.abs(a[1]-b[1])/run<=.08,id+' grade exceeds eight percent');
    }
  }
  assert.ok(byId.get(upper).length+byId.get(landing).length>byId.get(lower).length+byId.get(east).length);
  const c=overlap(faces(deck(byId.get(upper))),faces(deck(byId.get(lower))));
  assert.ok(c.area>100,'flyovers no longer cross');
  assert.ok(c.min-.65>5.2,'full-width crossing loses vertical separation');
  assert.ok(!geometry.supports.some(s=>s.id==='pier-'+lower+'-120'),'pier retained inside the dry approach');
  assert.ok(geometry.supports.some(s=>s.id==='pier-'+lower+'-135'),'missing transition pier');
  assert.ok(geometry.supports.some(s=>s.id==='pier-'+lower+'-188'),'missing open-span pier');
});

test('northbound freeway approach gains a recovery shoulder without changing the E Street gore',()=>{
  const r=byId.get(feeder),last=r.rows.at(-2),other=byId.get('e-street-to-sr54-east').rows.at(-2);
  const to=byId.get('ramp-i5-sr54-1-after-e-merge');
  assert.equal(r.lanes.forward,1);
  assert.equal(r.to,to.from);
  assert.ok(r.rows.some(p=>p[7]-3.65/2>=3-1e-6));
  assert.ok(Math.abs(Math.hypot(last[0]-other[0],last[2]-other[2])-3.65)<.001);
  assert.equal(last[1],other[1]);
});

test('rounded shoulders preserve their crest, toe and abutment edges',()=>{
  const rows=[0,10,20].map(z=>[[-20,0,z],[-7,9,z],[7,9,z],[20,0,z]]);
  const rounded=roundedGradeRows(rows,()=>true);
  assert.equal(rounded[1].length,8);
  for(const [i,r] of rows.entries())assert.deepEqual([rounded[i][0],rounded[i][3],rounded[i][4],rounded[i][7]],r);
  assert.ok(rounded[1][1][1]<rounded[0][1][1]);
  assert.deepEqual(roundedGradeRows(rows,()=>false),rows);
});

test('candidate dry approach fill leaves the existing bike routes and road crossings open',()=>{
  const ids=[upper,lower,landing,east,feeder,'ramp-sr54-e-street','sr54-west-taper'];
  const isUpdated=o=>ids.some(id=>new RegExp('^south-bay-'+id+'-\\d+-\\d+$').test(o.id));
  const base=objects.filter(o=>!o.id.startsWith('south-bay-grade-')&&!isUpdated(o));
  const revised=ids.flatMap(id=>deck(byId.get(id)));
  base.push(...revised);
  const ground=sweetwaterGround(base);
  for(const o of ground)validateTerrain(o.terrain);
  assert.ok(ground.some(o=>o.id.startsWith('south-bay-grade-'+lower+'-')&&o.terrain.columns===8),'missing rounded dry approach');
  assert.ok(!ground.some(o=>o.id.startsWith('south-bay-grade-'+upper+'-')),'earth in middle of upper flyover');
  const land=landSurvey(ground);
  let sampled=0;
  for(const face of terrainFaces(base.filter(o=>o.terrain?.surface==='firm'))){
    for(let i=0;i<3;i++)for(const t of [0,.5]){
      const [x,y,z]=mix(face[i],face[(i+1)%3],t),h=land(x,z);
      if(h===undefined)continue;sampled++;
      assert.ok(h<y-.005,'fill reaches pavement or bicycle path at '+[x,y,z]);
    }
  }
  assert.ok(sampled>1000);
  const bike=faces(base.filter(o=>o.id.startsWith('south-bay-coast-bike-')));
  const hit=overlap(faces(revised),bike);
  assert.ok(hit.area>100,'expected bicycle undercrossings');
  assert.ok(hit.min-.65>3,'bicycle undercrossing loses model clearance');
});
