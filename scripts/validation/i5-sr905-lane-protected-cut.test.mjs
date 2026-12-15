import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const candidate = '773db51161d5bdae350a2ef4ca2996744feb7d2b';
const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const git = (...args) => execFileSync('git',args,{maxBuffer:64*1024*1024});
const near = (actual,expected,tolerance=1e-7) =>
  assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} vs ${expected}`);

function faces(object) {
  assert.equal(object.yaw,0);
  const points=object.terrain.points.map(point=>point.map((v,i)=>object.position[i]+v*object.size[i]));
  const indices=[];
  for(let a=0;a<points.length-object.terrain.columns;a++) {
    if((a+1)%object.terrain.columns===0) continue;
    const b=a+object.terrain.columns;
    indices.push(a,b,a+1,a+1,b,b+1);
  }
  return Array.from({length:indices.length/3},(_,i)=>indices.slice(i*3,i*3+3).map(n=>points[n]));
}

function sampleHeight(object,[x,z]) {
  for(const face of faces(object)) {
    const [[ax,ay,az],[bx,by,bz],[cx,cy,cz]]=face;
    const denominator=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);
    const a=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/denominator;
    const b=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/denominator;
    const c=1-a-b;
    if([a,b,c].every(weight=>weight>=-1e-8&&weight<=1+1e-8)) return a*ay+b*by+c*cy;
  }
}

function polygonArea(points) {
  let twice=0;
  for(let i=0;i<points.length;i++) {
    const [x,z]=points[i], [u,v]=points[(i+1)%points.length];
    twice+=x*v-z*u;
  }
  return Math.abs(twice)/2;
}

test('protected west-lane cut retains lane 4155 but leaves a 0.598 m material step',t=>{
  const temp=mkdtempSync(join(tmpdir(),'protected-west-cut-'));
  t.after(()=>rmSync(temp,{recursive:true,force:true}));
  const files=git('archive',candidate,'frontend/scripts/i5-sr905-*.mjs',
    'frontend/src/worldBuilder/document','frontend/tests/fixtures/i5-sr905-road-release.json');
  execFileSync('tar',['-xf','-','-C',temp],{input:files});
  const result=JSON.parse(execFileSync(process.execPath,
    [join(temp,'frontend/scripts/i5-sr905-entry-ownership.mjs'),world,'--protect-west-lane']));
  assert.equal(result.fixtureId,'south-bay-i5-sr905-lane-protected-cut-v1');
  assert.equal(result.revision,world);
  assert.deepEqual(result.sourceAdjacency,[3602,4290]);
  assert.equal(createHash('sha256').update(JSON.stringify({edge:result.edge,cut:result.cut,
    worstSeam:result.worstSeam})).digest('hex'),
  'dcb595c219c581aa7713e1f4b4f44c40d2e47500496c1b2c5060d1ef455fa26f');

  const navBytes=git('show',world+':avenlab-server/src/assets/navigation/binational_practice.json');
  const collisionBytes=git('show',world+':avenlab-server/src/assets/blocks/binational_practice_colliders.json');
  assert.equal(createHash('sha256').update(navBytes).digest('hex'),result.navigationSha256);
  assert.equal(createHash('sha256').update(collisionBytes).digest('hex'),result.collisionSha256);
  const nav=JSON.parse(navBytes), collision=JSON.parse(collisionBytes);
  const lane=nav.lanes[4155], neighbor=nav.lanes[4154];
  assert.ok([lane,neighbor].every(row=>row.road==='bi-sr905-west-0'&&row.from===1257&&row.to===1258));
  const dx=lane.end.x-lane.start.x,dz=lane.end.z-lane.start.z,run=Math.hypot(dx,dz);
  const normal=[-dz/run,dx/run];
  const offset=([x,z])=>(x-lane.start.x)*normal[0]+(z-lane.start.z)*normal[1];
  const spacing=-offset([neighbor.start.x,neighbor.start.z]);
  near(spacing,3.65);
  near(result.halfWidthM,spacing/2);
  for(const point of result.edge) near(offset(point),result.halfWidthM);
  for(const polygon of result.cut) for(const point of polygon)
    assert.ok(offset(point)>=result.halfWidthM-1e-7,'cut intrudes into retained lane width');
  near(result.cut.reduce((sum,polygon)=>sum+polygonArea(polygon),0),36.98798189207761,1e-8);
  near(result.westCenterM,0);
  near(result.freewayCenterM,3.7766267319070437);

  const object=id=>collision.authored_layout.objects.find(row=>row.id===id);
  const point=[result.worstSeam.x,result.worstSeam.z];
  const westY=sampleHeight(object('bi-sr905-west-0'),point);
  const freewayY=sampleHeight(object('bi-i5-0-1'),point);
  near(westY,result.worstSeam.westY);
  near(freewayY,result.worstSeam.freewayY);
  near(westY-freewayY,0.5979477944874931);
  assert.ok(westY>freewayY,'expected retained west pavement above I-5 at the witness');
});
