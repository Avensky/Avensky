// Disposable local replacement at the west tie witness, in authored game metres.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {split} from './i5-sr905-edge-split.mjs';
import {area, triangles, intersectionArea, intersection} from './i5-sr905-support-footprint.mjs';
import {supportSampler} from './i5-sr905-receiver-fit.mjs';

const anchor = [1082.116680460356,2088.036782609007];
const run = 12, sides = [-3.25,0.25];

export function relocatedWestTie(revision) {
  assert.match(revision,/^[0-9a-f]{40}$/);
  const release = JSON.parse(readFileSync(new URL('../tests/fixtures/i5-sr905-road-release.json',import.meta.url)));
  const read = path => execFileSync('git',['show',revision+':avenlab-server/src/assets/'+path],{maxBuffer:32*1024*1024});
  const collision = read('blocks/binational_practice_colliders.json'), nav = read('navigation/binational_practice.json');
  const sha = bytes => createHash('sha256').update(bytes).digest('hex');
  assert.equal(sha(collision),release.collisionSha256);
  assert.equal(sha(nav),release.navigationSha256);
  const objects = JSON.parse(collision).authored_layout.objects;
  const get = id => objects.find(o=>o.id===id);
  const freeway=get('bi-i5-0-1'), west=get('bi-sr905-west-0');
  const fixedY=supportSampler(freeway), westY=supportSampler(west);
  const lanes=JSON.parse(nav).lanes;
  assert.ok(lanes[3602].road===freeway.id && lanes[3602].next.includes(4290) && lanes[4290].road==='bi-i5-905-ramp-0');
  // Orient the strip from the measured freeway edge that contains the witness.
  let tangent;
  for (const tri of triangles(freeway)) for (const [i,a] of tri.entries()) {
    const b=tri[(i+1)%3], dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
    const sx=anchor[0]-a[0], sz=anchor[1]-a[1], station=(sx*dx+sz*dz)/length;
    if (station<0 || station>length || Math.abs(sx*dz-sz*dx)>1e-7*length) continue;
    tangent=[dx,dz].map(v=>Math.sign(dx)*v/length);
  }
  assert.ok(tangent);
  const normal=[tangent[1],-tangent[0]];
  const point=(s,t)=>anchor.map((v,i)=>v+s*tangent[i]+t*normal[i]);
  const xyz=(p,y)=>{ assert.ok(Number.isFinite(y)); return [p[0],y,p[1]]; };
  // Ease the slope over one metre at each end and use constant grade in between.
  const rows=Array.from({length:run+1},(_,t)=>sides.map(s=>{
    const p=point(s,t), y0=fixedY(point(s,0)), y1=westY(point(s,run));
    const g0=y0-fixedY(point(s,-1)), g1=westY(point(s,run+1))-y1;
    const grade=(y1-y0-(g0+g1)/2)/(run-1);
    const y=t===0 ? y0 : t===run ? y1 : y0+(g0+grade)/2+(t-1)*grade;
    return xyz(p,y);
  }));
  const surface=rows.slice(1).flatMap(([c,d],i)=>{
    const [a,b]=rows[i];
    return [[a,b,c],[b,d,c]];
  });
  const plan=face=>face.map(([x,,z])=>[x,z]);
  const footprint=[point(sides[0],0),point(sides[1],0),point(sides[1],run),point(sides[0],run)];
  const retainedWest=[];
  let removedAreaM2=0;
  for (const tri of triangles(west)) {
    let pieces=[tri];
    for (const [i,a] of footprint.entries()) pieces=pieces.flatMap(poly=>split(poly,a,footprint[(i+1)%4]));
    for (const poly of pieces) {
      const center=[0,1].map(k=>poly.reduce((sum,p)=>sum+p[k]-anchor[k],0)/poly.length);
      const s=center[0]*tangent[0]+center[1]*tangent[1], t=center[0]*normal[0]+center[1]*normal[1];
      if (s>sides[0] && s<sides[1] && t>0 && t<run) { removedAreaM2+=area(poly); continue; }
      for(let i=1;i+1<poly.length;i++) {
        const face=[poly[0],poly[i],poly[i+1]];
        if(area(face)>1e-9) retainedWest.push(face.map(p=>xyz(p,westY(p))));
      }
    }
  }
  const overlapM2 = id => triangles(get(id)).reduce((total,tri)=>
    total+surface.reduce((sum,f)=>sum+intersectionArea(plan(f),tri),0),0);
  const fixedOverlapM2=Object.fromEntries([freeway.id,'bi-i5-1-0','bi-i5-905-ramp-0','bi-sr905-0'].map(id=>[id,overlapM2(id)]));
  // Cut each side segment at installed triangle edges. Both heights are
  // linear on each overlap, so its maximum step is attained at an endpoint.
  let sideStep={absoluteM:0};
  for(let i=0;i<run;i++) for(let side=0;side<2;side++) {
    const a=rows[i][side], b=rows[i+1][side];
    for(const tri of triangles(west)) {
      const clipped=intersection(plan([a,b]),tri);
      for(const p of clipped) {
        const t=(p[0]-a[0])*normal[0]+(p[1]-a[2])*normal[1];
        const y=a[1]+t*(b[1]-a[1]), sourceY=westY(p);
        assert.ok(Number.isFinite(sourceY));
        const absoluteM=Math.abs(y-sourceY);
        if(absoluteM>sideStep.absoluteM) sideStep={absoluteM,side,stationM:i+t,xyz:xyz(p,y),sourceY};
      }
    }
  }
  return {fixtureId:'south-bay-i5-sr905-relocated-west-tie-v1',revision,worldId:'binational_practice',
    collisionSha256:sha(collision),navigationSha256:sha(nav),sourceAdjacency:[3602,4290],receiverId:west.id,
    surface,retainedWest,removedAreaM2,fixedOverlapM2,sideStep,status:'isolated-cross-section-pending-side-joins'};
}
if(import.meta.main) console.log(JSON.stringify(relocatedWestTie(process.argv[2]),null,2));
