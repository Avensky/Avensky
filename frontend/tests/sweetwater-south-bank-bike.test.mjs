import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {southBikeJunction,southBikeAlignment,packBikeSamples,southBankBikeObjects,southBikePrefix} from '../src/worldBuilder/generation/sweetwaterBikeway.mjs';
import {channelFoot,riverSpans,worldRow} from '../src/worldBuilder/generation/sweetwaterGirders.mjs';
import {sweetwaterGround} from '../src/worldBuilder/generation/sweetwaterGround.mjs';
import {validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';
import {terrainFaces,landSurvey} from '../src/worldBuilder/generation/landSurvey.ts';

const installed=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
const {objects}=JSON.parse(readFileSync(process.env.AVENSKY_COLLIDER_MAP??installed,'utf8')).authored_layout;
// The preflight can run before or after the production world has been
// exported. Preserve the old paths and all unrelated surrounding objects.
const base=objects.filter(o=>!o.id.startsWith('south-bay-grade-')&&
  !o.id.startsWith(southBikePrefix)&&!o.id.startsWith('south-bay-coast-cycle-south-'));
const bay=base.filter(o=>o.id.startsWith('south-bay-coast-bike-i5-'))
  .sort((a,b)=>Number(a.id.split('-').at(-1))-Number(b.id.split('-').at(-1)));
const bayRows=[];
for(const o of bay){
  const pts=o.terrain.points.map(p=>worldRow(o,p));
  for(let i=bayRows.length?2:0;i<pts.length;i+=2)bayRows.push(pts.slice(i,i+2));
}
const seam=southBikeJunction(bayRows),samples=southBikeAlignment(seam);
const added=southBankBikeObjects(bayRows,base),path=added.find(o=>o.id.startsWith(southBikePrefix));
const run=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const cross=(a,b,p)=>(b[0]-a[0])*(p[2]-a[2])-(b[2]-a[2])*(p[0]-a[0]);
const face=t=>{
  const det=cross(...t);
  if(Math.abs(det)<1e-8)return;
  if(det<0)t=t.slice().reverse();
  return {t,box:[Math.min(...t.map(p=>p[0])),Math.min(...t.map(p=>p[2])),
    Math.max(...t.map(p=>p[0])),Math.max(...t.map(p=>p[2]))]};
};
const faces=objects=>[...terrainFaces(objects)].map(face).filter(Boolean);
// Clip whole triangles so the shoulder/edge of the path gets the
// same clearance check as its centreline.
function overlap(a,b){
  let area=0,min=Infinity,max=-Infinity;
  for(const {t,box} of a)for(const {t:u,box:v} of b){
    if(v[0]>=box[2]||v[1]>=box[3]||box[0]>=v[2]||box[1]>=v[3])continue;
    let poly=t.slice();
    for(let i=0;i<3&&poly.length;i++){
      const p=u[i],q=u[(i+1)%3];let w=poly.at(-1),dw=cross(p,q,w),out=[];
      for(const z of poly){
        const dz=cross(p,q,z);
        if((dw>=0)!==(dz>=0))out.push(mix(w,z,dw/(dw-dz)));
        if(dz>=0)out.push(z);w=z;dw=dz;
      }poly=out;
    }
    if(poly.length<3)continue;
    const pa=Math.abs(poly.reduce((s,p,i)=>s+p[0]*poly[(i+1)%poly.length][2]-p[2]*poly[(i+1)%poly.length][0],0))/2;
    if(pa<1e-7)continue;
    area+=pa;
    const det=cross(...u),[p,q,r]=u;
    for(const x of poly){
      const y=p[1]+((q[1]-p[1])*cross(p,x,r)+(r[1]-p[1])*cross(p,q,x))/det;
      min=Math.min(min,x[1]-y);max=Math.max(max,x[1]-y);
    }
  }
  return {area,min,max};
}
function footprint(o,y){
  const [x,,z]=o.position,[w,,l]=o.size,a=o.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const q=(i,j)=>[x+c*i*w+s*j*l,y,z-s*i*w+c*j*l];
  return [[q(-.5,-.5),q(-.5,.5),q(.5,-.5)],[q(.5,-.5),q(-.5,.5),q(.5,.5)]].map(face).filter(Boolean);
}

test('south bike path is a smooth independent 3.7 m ribbon with a flush Bayside T',()=>{
  const join=landSurvey(bay);
  const first=path.terrain.points.slice(0,2).map(p=>worldRow(path,p));
  for(let i=0;i<2;i++){
    assert.ok(Math.hypot(...first[i].map((v,k)=>v-seam[i][k]))<.001);
    assert.ok(Math.abs(join(seam[i][0],seam[i][2])-seam[i][1])<.002,'step at Bayside edge');
  }
  assert.ok(path.solid&&path.terrain.surface==='firm'&&!path.terrain.traffic);
  assert.ok(samples.at(-1).station>400);
  let maxGrade=0,minRadius=Infinity;
  for(const [i,p] of samples.entries()){
    assert.ok(Math.abs(run(...p.row)-3.7)<.001,'width change');
    assert.ok(Math.abs(p.row[1][1]-p.row[0][1])/3.7<.04,'excess crossfall');
    assert.ok(p.point[1]>.5);
    if(p.point[0]>=395)for(const q of p.row)assert.ok(channelFoot(q[0],q[2]).distance>22,'trail intrudes into boat channel');
    if(!i)continue;
    const q=samples[i-1],d=p.station-q.station;
    assert.ok(d>0&&d<2.5,'broken/reversed sample spacing');
    maxGrade=Math.max(maxGrade,Math.abs(q.point[1]-p.point[1])/d);
    const turn=Math.acos(Math.max(-1,Math.min(1,p.normal[0]*q.normal[0]+p.normal[2]*q.normal[2])));
    if(turn>1e-8)minRadius=Math.min(minRadius,d/turn);
  }
  assert.ok(maxGrade<.05,'steep bicycle grade '+maxGrade);
  assert.ok(minRadius>12,'sharp bicycle turn '+minRadius);
  const packed=packBikeSamples(samples);
  assert.ok(packed.length<samples.length/2,'collision mesh was not compacted');
  assert.equal(path.terrain.points.length,packed.length*2);
  const centers=packed.map(p=>mix(...p.row,.5));
  for(let i=1;i<centers.length;i++){
    const [a,b]=centers.slice(i-1,i+1);
    assert.ok(Math.abs(a[1]-b[1])/run(a,b)<.05);
    if(i===1)continue;
    const q=centers[i-2],u=Math.atan2(a[2]-q[2],a[0]-q[0]),v=Math.atan2(b[2]-a[2],b[0]-a[0]);
    assert.ok(Math.abs(Math.atan2(Math.sin(u-v),Math.cos(u-v)))<7*Math.PI/180,'packed bike corner');
  }
  let cost=0;
  for(const o of added){
    cost+=o.parts.length;
    if(o.terrain)cost+=validateTerrain(o.terrain);
  }
  assert.ok(cost<=550,'local cycleway shape budget exceeded '+cost);
});

test('the full bike width clears pavement, trolley undersides, and bridge columns',()=>{
  const trail=faces([path]);
  const paved=overlap(faces(base.filter(o=>o.terrain?.traffic)),trail);
  assert.ok(paved.area>100,'expected multiple road crossings');
  assert.ok(paved.min-.65>3,'road soffit clearance '+(paved.min-.65));
  let railArea=0;
  for(const o of base.filter(o=>o.piece==='trolley-track')){
    const under=overlap(footprint(o,o.position[1]-o.size[1]),trail);
    if(under.area<=.01)continue;
    railArea+=under.area;
    assert.ok(under.min>3,'trolley underside conflicts with trail '+o.id);
  }
  assert.ok(railArea>10,'missing rail crossing');
  for(const o of base.filter(o=>o.solid&&(o.piece==='bridge-support'||
    /^south-bay-river-(?:trolley-bent|pier-|i5-bent)/.test(o.id)))){
    const hit=overlap(trail,footprint(o,o.position[1]));
    if(hit.area<=.001)continue;
    assert.ok(hit.min>o.size[1]||hit.max< -3,'column intrudes into bike lane '+o.id);
  }
});

test('the low trail bench and revised freeway earthwork never bury the cycle ribbon',()=>{
  const world=[...base,...added],ground=sweetwaterGround(world);
  const bench=added.find(o=>o.id==='south-bay-coast-cycle-south-bank');
  assert.ok(bench?.solid&&bench.terrain.surface==='dirt');
  assert.ok(ground.some(o=>o.id==='south-bay-grade-east-landing'),'lost main eastbound embankment');
  const land=landSurvey([...world,...ground].filter(o=>['grass','sand','dirt'].includes(o.terrain?.surface)));
  let count=0;
  const packed=packBikeSamples(samples);
  for(let i=1;i<packed.length;i++){
    for(const t of [0,.25,.5,.75,1]){
      const a=mix(packed[i-1].row[0],packed[i].row[0],t);
      const b=mix(packed[i-1].row[1],packed[i].row[1],t);
      for(const u of [0,.25,.5,.75,1]){
        const [x,y,z]=mix(a,b,u),h=land(x,z);
        if(h===undefined)continue;
        count++;
        assert.ok(h<y+.005,'buried path at '+[x,y,z,h]);
      }
    }
  }
  assert.ok(count>1000);
  const spans=[...riverSpans(world,true)].filter(s=>s.bikeCrossing&&s.foot.distance>56);
  assert.ok(spans.length>0,'missing girders at the bike underpass beyond the river mask');
});
