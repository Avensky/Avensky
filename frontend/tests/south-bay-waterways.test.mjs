import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {terrainIndices} from '../src/worldBuilder/document/terrainGrid.ts';
import {excavationRun} from '../src/worldBuilder/generation/excavationProfile.ts';

import {bayFleet,bayPose} from '../src/world/southBayFleet.ts';
import fleetChart from '../../avenlab-server/src/assets/south-bay-fleet.json' with {type:'json'};

const installed = new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json', import.meta.url);
const objects = JSON.parse(readFileSync(process.env.AVENSKY_COLLIDER_MAP ?? installed, 'utf8')).authored_layout.objects;

function world(o,p) {
  const theta = o.yaw * Math.PI / 180, cos = Math.cos(theta), sin = Math.sin(theta);
  const [x,y,z] = p.map((n,i) => n * o.size[i]);
  return [o.position[0]+x*cos+z*sin, o.position[1]+y, o.position[2]-x*sin+z*cos];
}

// Sample the installed, rounded triangles, using the same diagonal as the native collider.
function terrainSampler(members) {
  const buckets = new Map();
  for (const obj of members) {
    if (!obj.terrain) continue;
    const grid = obj.terrain, pts = grid.points.map(p=>world(obj,p)), indices = terrainIndices(grid);
    for (let k=0; k<indices.length; k+=3) {
      const [a,b,c] = indices.slice(k,k+3).map(i=>pts[i]);
      const ux=b[0]-a[0], uz=b[2]-a[2], vx=c[0]-a[0], vz=c[2]-a[2], det=ux*vz-vx*uz;
      if (Math.abs(det)<1e-9) continue;
      const face={id:obj.id,a,b,c,ux,uz,vx,vz,det};
      const xs=[a[0],b[0],c[0]], zs=[a[2],b[2],c[2]];
      for(let i=Math.floor(Math.min(...xs)/64); i<=Math.floor(Math.max(...xs)/64); i++)
        for(let j=Math.floor(Math.min(...zs)/64); j<=Math.floor(Math.max(...zs)/64); j++){
          const key=i+','+j; if(!buckets.has(key)) buckets.set(key,[]); buckets.get(key).push(face);
        }
    }
  }
  return (x,z) => {
    const hits=[];
    for(const {id,a,b,c,ux,uz,vx,vz,det} of buckets.get(Math.floor(x/64)+','+Math.floor(z/64))??[]) {
      const u=((x-a[0])*vz-(z-a[2])*vx)/det, v=(ux*(z-a[2])-uz*(x-a[0]))/det;
      if(u>=-1e-6 && v>=-1e-6 && u+v<=1+1e-6) hits.push({id,y:a[1]+u*(b[1]-a[1])+v*(c[1]-a[1])});
    }
    return hits;
  };
}

const land = terrainSampler(objects.filter(o=>o.solid && ['grass','dirt','sand'].includes(o.terrain?.surface)));
const paved = terrainSampler(objects.filter(o=>o.solid && o.terrain?.surface==='firm'));
const lerp=(a,b,t)=>a.map((n,i)=>n+t*(b[i]-n));
const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));

function numberedRoad(prefix) {
  return objects.filter(o=>o.id.startsWith(prefix) && /^\d+$/.test(o.id.slice(prefix.length)))
    .sort((a,b)=>Number(a.id.slice(prefix.length))-Number(b.id.slice(prefix.length)))
    .map(o=>{
      assert.ok(o.solid, o.id+' must support vehicles');
      const run=excavationRun(o);
      assert.ok(run, o.id+' needs a physical floor');
      assert.ok(run.width>=4.4, o.id+' driving width '+run.width);
      return {...run,id:o.id};
    });
}

function orderedRuns(segments) {
  assert.ok(segments.length>2,'Tunnel floor segments missing');
  // Native slabs can use either yaw convention. Use measured endpoints to orient
  // each piece, requiring full 3-D continuity, including the over/under crossing.
  const [first,second]=segments;
  const nearestNext=p=>Math.min(gap(p,second.a),gap(p,second.b));
  const chain=[nearestNext(first.a)<nearestNext(first.b)?{...first,a:first.b,b:first.a}:first];
  for(const s of segments.slice(1)){
    const prev=chain.at(-1).b, flip=gap(prev,s.b)<gap(prev,s.a);
    const next=flip?{...s,a:s.b,b:s.a}:s;
    assert.ok(gap(prev,next.a)<.08,next.id+' floor join '+gap(prev,next.a)+' m');
    chain.push(next);
  }
  return chain;
}

test('the occupied road and a complete vehicle fit through both bay tunnel alignments',t=>{
  const transit=orderedRuns(numberedRoad('south-bay-tube-road-'));
  const race=orderedRuns(numberedRoad('south-bay-glass-run-road-'));
  assert.ok(gap(race.at(-1).b,race[0].a)<.08,'Race course must close on the same deck');
  const surfaceJoin=(p,which)=>paved(p[0],p[2]).some(hit=>which(hit.id) && Math.abs(hit.y-p[1])<.15);
  const access=objects.find(o=>o.id==='south-bay-glass-run-access' && o.solid);
  assert.ok(access,'Race access must exist');
  const spur=excavationRun(access), tips=[spur.a,spur.b];
  assert.ok(tips.some(p=>surfaceJoin(p,id=>id.startsWith('bay-strand-'))),'Race access requires a level road entry');
  assert.ok(tips.some(p=>race.some(s=>gap(p,s.a)<.08)),'Race access must meet a course floor on the same deck');
  // Sample the actual double crossing in plan. Two track ends should be
  // horizontally coincident here while preserving two different elevations.
  const sideBySide=race.flatMap((s,i)=>race.slice(i+1).filter(r=>Math.hypot(s.a[0]-r.a[0],s.a[2]-r.a[2])<.12)
    .map(r=>Math.abs(s.a[1]-r.a[1])));
  assert.ok(sideBySide.some(h=>h>=8),'Missing vertically separated race crossing');
  const endpoints=[transit[0].a,transit.at(-1).b];
  const neighbors=endpoints.map(([x,y,z])=>paved(x,z).filter(p=>Math.abs(p.y-y)<.15).map(p=>p.id));
  assert.ok(neighbors.some(h=>h.some(id=>id.startsWith('bay-strand-'))),'Western portal must touch the original Strand pavement');
  assert.ok(neighbors.some(h=>h.some(id=>id.startsWith('south-bay-street-'))),'Eastern portal must touch National City pavement');
  assert.ok(transit.some(s=>s.b[1]<-5),'Public tunnel must pass below bay water');
  assert.ok(race.some(s=>s.b[1]<-5)&&race.some(s=>s.b[1]>2),'Race needs submerged and elevated sections');
  let samples=0;
  for(const s of [...race,...transit]){
    const dx=s.b[0]-s.a[0], dz=s.b[2]-s.a[2], length=Math.hypot(dx,dz);
    assert.ok(Math.abs(s.b[1]-s.a[1])<=length*.18+.001, s.id+' exceeds 18% driving grade');
    const steps=Math.max(1,Math.ceil(length/2));
    for(let i=0;i<=steps;i++){
      const [cx,y,cz]=lerp(s.a,s.b,i/steps);
      for(const lateral of [-1,0,1]){
        const x=cx+lateral*dz/length,z=cz-lateral*dx/length;
        const conflict=land(x,z).find(p=>p.y>y+.13 && p.y<y+2.1);
        assert.ok(!conflict, s.id+' vehicle overlaps '+JSON.stringify(conflict)+' at '+[x,y,z].map(n=>n.toFixed(2)));
        samples++;
      }
    }
  }
  t.diagnostic(samples+' vehicle-envelope samples across both physical courses');
});

function waterPlane(o) {
  const yaw=o.yaw*Math.PI/180,cos=Math.cos(yaw),sin=Math.sin(yaw);
  return (x,z)=>{
    const dx=x-o.position[0],dz=z-o.position[2];
    const u=(dx*cos-dz*sin)/o.size[0],v=(dx*sin+dz*cos)/o.size[2];
    return o.parts.some(p=>p.shape==='box' && p.solid===false &&
      Math.abs(u-p.position[0])<=p.size[0]/2+.00001 &&
      Math.abs(v-p.position[2])<=p.size[2]/2+.00001 &&
      Math.abs(o.position[1]+(p.position[1]+p.size[1]/2)*o.size[1])<.04);
  };
}

// Independent, in-world navigation landmarks. A 20 m fairway must stay wet
// from the marina entrance, under both freeways and the railway, to inland water.
const fairway=[[215,947],[266,947],[340,936],[412,913],[516,844],[638,745],[790,643],[950,551],[1120,490],[1300,467],[1500,480],[1660,449]];
test('the river retains a continuous wetted fairway and the bed clears a small-boat keel',t=>{
  const waters=objects.filter(o=>o.piece==='coastal-water-visual' && !o.solid).map(waterPlane);
  let samples=0, shallowest=-Infinity;
  for(let j=1;j<fairway.length;j++) {
    const a=fairway[j-1], b=fairway[j];
    const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz),steps=Math.ceil(length/3);
    for(let i=0;i<=steps;i++){
      const [cx,cz]=lerp(a,b,i/steps);
      for(const offset of [-10,-5,0,5,10]){
        const x=cx-offset*dz/length,z=cz+offset*dx/length;
        assert.ok(waters.some(wet=>wet(x,z)), 'Dry water mesh at '+[x,z].map(n=>n.toFixed(2)));
        const terrain=land(x,z);
        assert.ok(terrain.length,'Missing riverbed at '+[x,z]);
        const top=Math.max(...terrain.map(p=>p.y));
        assert.ok(top<=-2,'Emergent riverbed/blockage '+JSON.stringify(terrain)+' at '+[x,z]);
        shallowest=Math.max(shallowest,top); samples++;
      }
    }
  }
  t.diagnostic(samples+' independent transverse samples; shallowest bed '+shallowest.toFixed(2)+' m');
});

test('salt pond dikes have a dry usable crown and meet the existing Imperial Beach road',()=>{
  const dikes=objects.filter(o=>o.id.startsWith('south-bay-coast-salt-') && o.terrain?.columns===4);
  assert.ok(dikes.length>=2,'Salt pond routes are missing');
  const palm=objects.filter(o=>o.id.startsWith('bin-ib-palm-') && o.piece==='excavated-road');
  function meetsPalm([x,y,z]) {
    for (const o of palm) {
      const yaw=o.yaw*Math.PI/180,dx=x-o.position[0],dz=z-o.position[2];
      const u=(dx*Math.cos(yaw)-dz*Math.sin(yaw))/o.size[0], v=(dx*Math.sin(yaw)+dz*Math.cos(yaw))/o.size[2];
      const floor=o.parts[0],du=u-floor.position[0];
      if(Math.abs(du)>floor.size[0]/2 || Math.abs(v-floor.position[2])>floor.size[2]/2) continue;
      const surface=o.position[1]+o.size[1]*(floor.position[1]+floor.size[1]/2+du*(floor.rise??0)/floor.size[0]);
      if(Math.abs(surface-y)<.15)return true;
    }
    return false;
  }
  let roadContact=false;
  for(const o of dikes){
    assert.ok(o.solid && o.terrain.surface==='dirt',o.id+' requires a physical dirt surface');
    const pts=o.terrain.points.map(p=>world(o,p));
    for(let i=0;i<pts.length;i+=4){
      const left=pts[i+1],right=pts[i+2];
      assert.ok(Math.min(left[1],right[1])>.12,o.id+' submerged wheel path');
      assert.ok(Math.hypot(right[0]-left[0],right[2]-left[2])>=4.2,o.id+' too narrow for a vehicle');
      for(const p of [left,lerp(left,right,.5),right]){
        roadContact ||= meetsPalm(p);
      }
    }
  }
  assert.ok(roadContact, 'Salt dikes require a physical approach to Palm Avenue at pavement elevation');
});

test('the wide Coronado headland tapers to a Strand with water on both sides',()=>{
  const ground=(x,z)=>Math.max(...land(x,z).map(p=>p.y));
  for(let x=-500;x<=-150;x+=25)assert.ok(ground(x,260)>.2,'Headland gap at '+x);
  const strand=objects.find(o=>o.id==='bay-strand-0');
  assert.ok(strand,'Silver Strand road missing');
  const points=strand.terrain.points.map(p=>world(strand,p));
  // The original Strand centerline anchors the width check. Pick the first
  // middle-of-road cross-section near z=600 and sample across its actual normal.
  const rows=[];
  for(let i=0;i<points.length;i+=2)rows.push([points[i],points[i+1]]);
  const [a,b]=rows.sort((l,r)=>Math.abs((l[0][2]+l[1][2])/2-600)-Math.abs((r[0][2]+r[1][2])/2-600))[0];
  const [cx,y,cz]=lerp(a,b,.5),w=Math.hypot(b[0]-a[0],b[2]-a[2]),nx=(b[0]-a[0])/w,nz=(b[2]-a[2])/w;
  assert.ok(ground(cx,cz)>.1 && ground(cx,cz)<=y+.03,'Strand road must stay above its shore base');
  for(const d of [-100,100])assert.ok(ground(cx+d*nx,cz+d*nz)<-.1,'Strand is cut off from water on one side');
});
test('Point Loma and North Island have separate tips and a continuous harbour entrance',()=>{
  const bed=(x,z)=>Math.max(...land(x,z).map(p=>p.y));
  const water=objects.filter(o=>o.piece==='coastal-water-visual' && !o.solid).map(waterPlane);
  // Trace the entrance from the ocean round the north side of the airfield.
  const entrance=[[-784,610],[-778,355],[-754,246],[-687,142],[-536,52],[-387,38],[-172,151],[-85,200]];
  for(let i=1;i<entrance.length;i++)for(let j=0;j<=30;j++){
    const [x,z]=lerp(entrance[i-1],entrance[i],j/30);
    const y=bed(x,z);
    assert.ok(Number.isFinite(y)&&y<-.5&&water.some(w=>w(x,z)),'Closed harbour entrance at '+[x,z,y]);
  }
  for(const [x,z] of [[-911,530],[-674,356],[-520,119],[-332,127],[-260,388]])
    assert.ok(bed(x,z)>.1,'Missing coastal land at '+[x,z]);
  for(const [x,z] of [[-943,597],[-480,370],[-387,391],[-67,333],[-106,425]])
    assert.ok(bed(x,z)<-.3,'Old land protruding at '+[x,z]);
});

test('the village and full Strand have dry support to Imperial Beach while the pier reaches water',t=>{
  const bed=(x,z)=>Math.max(...land(x,z).map(p=>p.y));
  const roads=objects.filter(o=>/^bay-(?:strand-\d+|orange-0|shops-0|park-0|village-0)$/.test(o.id));
  assert.ok(roads.length>=9);
  let samples=0;
  for(const o of roads){
    const pts=o.terrain.points.map(p=>world(o,p));
    for(let i=0;i+3<pts.length;i+=2)for(const f of [.05,.5,.95]){
      const a=lerp(pts[i],pts[i+1],f),b=lerp(pts[i+2],pts[i+3],f);
      for(let j=0;j<=5;j++){
        const [x,y,z]=lerp(a,b,j/5),h=bed(x,z);
        assert.ok(h>0&&h<=y+.03,o.id+' unsupported or buried at '+[x,y,z,h]);
        samples++;
      }
    }
  }
  for(let x=378;x<=545;x+=2)assert.ok(bed(x,1829)>.1,'Water gap on Palm Avenue at '+x);
  assert.ok(bed(369,1878)>.1 && bed(320,1878)<-.5,'Imperial Beach pier must cross the shore');
  for(const [x,z] of [[110,811],[198,925],[302,1100],[410,1300],[411,1450]])
    assert.ok(bed(x,z)<-.1,'Bay closed against the Strand at '+[x,z]);
  t.diagnostic(samples+' samples under the village and Strand pavement');
});

test('the industrial point encloses the yacht basin while the tidal creek and open bay remain separate',()=>{
  const wet=objects.filter(o=>o.piece==='coastal-water-visual'&&!o.solid).map(waterPlane);
  const top=(x,z)=>Math.max(...land(x,z).map(p=>p.y));
  // Independent shore surveys. The vehicle yard replaces part of the
  // previous open water. The western fairway still clears the full point.
  for(const z of [677,700,750,800,824,830]){
    for(let x=134;x<=155;x+=2){
      const floor=land(x,z);
      assert.ok(floor.length && floor.every(h=>h.y<-.70),'Dry patch in outer bay at '+[x,z]);
      assert.ok(wet.some(hit=>hit(x,z)),'Missing bay water at '+[x,z]);
    }
  }
  for(let z=680;z<=815;z+=3)for(let x=182;x<=238;x+=4)
    assert.ok(Math.abs(top(x,z)-1.15)<.002,'Uneven staging yard at '+[x,z]);
  for(let z=827;z<=895;z+=2){
    assert.ok(top(210,z)>.5,'Missing shelter on seaward side at '+z);
    for(let x=218;x<=246;x+=2)assert.ok(top(x,z)<-1,'Dry slip at '+[x,z]);
  }
  for(let z=893;z<=940;z++) {
    assert.ok(top(220,z)<-.6,'Basin mouth blocked at '+z);
    assert.ok(wet.some(hit=>hit(220,z)));
  }
  for(const [x,z] of [[266,674],[246,707],[265,735],[249,762],[253,774],[265,797],[264,816]]){
    assert.ok(top(x,z)<-.4,'Dry tidal channel at '+[x,z]);
    assert.ok(top(x-4,z)>0,'Missing west bank at '+[x,z]);
    if(z===707||z===774)assert.ok(top(x+4,z)<0,'Closed side channel');
    else assert.ok(top(x+4,z)>0,'Missing east bank at '+[x,z]);
  }
  // Low sandy shelf on the south side ends before the former trail cut.
  for(const x of [235,251,269])assert.ok(top(x,975)>.05);
  // Follow the inlet between the Strand and the new freeway hills. The
  // eastern toe of navigable water now bends west at the E Street climb.
  for(const [z,start,end] of [[1060,274,334],[1120,280,310],[1141,298,316],[1200,314,362],[1350,374,465]]){
    for(let x=start;x<=end;x+=2){
      const floor=land(x,z);
      assert.ok(floor.length&&floor.every(h=>h.y<0),'South inlet filled at '+[x,z]);
      assert.ok(wet.some(hit=>hit(x,z)),'Missing south inlet at '+[x,z]);
    }
  }
  for(const z of [700,750,800]){
    const flats=[];
    for(let x=281;x<=372;x++)
      flats.push(...land(x,z).filter(h=>h.id.startsWith('south-bay-coast-paradise-marsh-')).map(h=>h.y));
    assert.ok(flats.filter(y=>y>.1&&y<.4).length>15,'Missing inland bank at '+z);
    assert.ok(flats.some(y=>y<-.1),'Filled tidal creek at '+z);
  }
});

test('Barrio drive connects a turning court, four parking bays and a through bay to the water',t=>{
  const prefix='south-bay-coast-launch-';
  const lot=objects.filter(o=>o.id.startsWith(prefix));
  const pavement=terrainSampler(lot), height=(x,z)=>pavement(x,z)[0]?.y;
  const water=objects.filter(o=>o.piece==='coastal-water-visual'&&!o.solid).map(waterPlane);
  const garage=lot.find(o=>o.id===prefix+'garage');
  assert.ok(garage?.solid);
  // Probe each stall at body and roof height, excluding the end wheel stops.
  for(const [index,cz] of [406.6,409.43,412.25,415.08,419].entries()){
    const tow=index===4,end=tow?309.8:299.95,half=tow?1.65:1.15;
    for(const part of garage.parts.filter(p=>p.solid)){
      const [x,y,z]=world(garage,part.position),[w,h,d]=part.size.map((v,i)=>v*garage.size[i]);
      if(x-w/2>=end||x+w/2<293||Math.abs(z-cz)>half+d/2)continue;
      assert.ok(y-h/2>=.64+(tow?3.8:2.4),'Blocked parking space '+index);
    }
    assert.ok(Math.abs(height(295,cz)-.64)<.001);
  }
  const street=objects.find(o=>o.id==='bin-barrio-approach-5'),drive=lot.find(o=>o.id===prefix+'access');
  const pts=drive.terrain.points.map(p=>world(drive,p));
  for(const p of pts.slice(1,3)){
    const a=street.yaw*Math.PI/180,slab=street.parts[0];
    const u=((p[0]-street.position[0])*Math.cos(a)-(p[2]-street.position[2])*Math.sin(a))/street.size[0];
    const y=street.position[1]+street.size[1]*(slab.position[1]+slab.size[1]/2+u*slab.rise);
    assert.ok(Math.abs(p[1]-y)<.001,'Step at Barrio Logan street');
  }
  let clearance=Infinity;
  for(let i=4;i<pts.length;i+=4)for(let j=0;j<=24;j++)for(const f of [.04,.25,.5,.75,.96]){
    const [x,y,z]=lerp(lerp(pts[i-3],pts[i-2],f),lerp(pts[i+1],pts[i+2],f),j/24);
    assert.ok(land(x,z).every(h=>h.y<y),'Obstructed launch access at '+[x,z]);
    for(const h of paved(x,z))if(!h.id.startsWith(prefix))clearance=Math.min(clearance,h.y-y);
  }
  assert.ok(Number.isFinite(clearance)&&clearance>5.5);
  for(let x=265.25;x<293;x++)for(let z=405.25;z<433;z++)
    assert.ok(Math.abs(height(x,z)-.64)<.001,'Uneven 28 m court');
  for(const z of [416.1,419,421.9]){
    let prev;
    for(let x=229.25;x<=308;x+=.25){
      const y=height(x,z);
      assert.ok(Number.isFinite(y)&&land(x,z).every(h=>h.y<y+.01),'Missing surface near '+[x,z]);
      if(prev!==undefined)assert.ok(y>=prev-.001&&y-prev<=.028,'Abrupt change on launch');
      prev=y;
    }
    for(let x=218;x<=236;x++){
      assert.ok(water.some(hit=>hit(x,z)),'Missing launch water');
      assert.ok(Math.max(...land(x,z).map(h=>h.y),height(x,z)??-Infinity)<-.75,'Shallow toe');
    }
  }
  t.diagnostic('Minimum sampled pavement gap above driveway '+clearance.toFixed(2)+' m');
});

// A possible launch course, in world metres. The centerline starts on
// the flooded part of the ramp. Pass east of the glass tunnel, west of
// commercial traffic, then turn south of the fishing grounds.
function launchCourse(){
  const samples=[];
  const add=(x,z,dx,dz)=>{
    const length=Math.hypot(dx,dz);
    samples.push({x,z,c:dx/length,s:dz/length});
  };
  function shift(z,start,end,offset){
    const t=Math.max(0,Math.min(1,(z-start)/(end-start)));
    return [offset*t*t*(3-2*t),offset*6*t*(1-t)/(end-start)];
  }
  for(let x=234;x>=222;x-=.5)add(x,419,-1,0);
  for(let k=1;k<=80;k++){
    const q=k*Math.PI/160;
    add(222-24*Math.sin(q),443-24*Math.cos(q),-Math.cos(q),Math.sin(q));
  }
  for(let z=443.5;z<=937;z+=.5){
    const [west,dw]=shift(z,536,665,-65), [east,de]=shift(z,766,856,61);
    add(198+west+east,z,dw+de,1);
  }
  for(let k=1;k<=64;k++){
    const q=k*Math.PI/128;
    add(214-20*Math.cos(q),937+20*Math.sin(q),Math.sin(q),Math.cos(q));
  }
  const [riverX,riverZ]=fairway[1];
  for(let x=214.5;x<=riverX;x+=.5){
    const [rise,dz]=shift(x,214,riverX,riverZ-957);
    add(x,957+rise,1,dz);
  }
  return samples;
}

test('a small craft can reach the Sweetwater fairway from the trailer ramp',t=>{
  const route=launchCourse(), halfLength=3.2,halfBeam=1.1,draft=.35;
  const radius=Math.hypot(halfLength,halfBeam);
  const water=objects.filter(o=>o.piece==='coastal-water-visual'&&!o.solid).map(waterPlane);
  let underKeel=Infinity,traffic=Infinity;
  for(const {x,z,c,s} of route){
    for(const u of [-halfLength,-halfLength/2,0,halfLength/2,halfLength]){
      for(const v of [-halfBeam,0,halfBeam]){
        const a=x+c*u-s*v,b=z+s*u+c*v,ground=land(a,b);
        assert.ok(ground.length && water.some(wet=>wet(a,b)),'Missing bay at '+[a,b]);
        for(const h of [...ground,...paved(a,b)]){
          if(h.y>3)continue;
          assert.ok(h.y< -draft-.2,'Shallow passage at '+[a,b]+' on '+h.id);
          underKeel=Math.min(underKeel,-draft-h.y);
        }
      }
    }
  }
  const fleetIds=new Set(bayFleet.map(v=>v.id));
  for(const o of objects){
    if(!o.solid||o.terrain||fleetIds.has(o.id)||o.position[1]>3||o.position[1]+o.size[1]< -draft)continue;
    const r=radius+Math.hypot(o.size[0],o.size[2])/2;
    assert.ok(!route.some(p=>(p.x-o.position[0])**2+(p.z-o.position[2])**2<=r*r),'Check berth or pier '+o.id);
  }
  // The full circle around the launch boat must clear the rotated
  // rectangles of the moving vessels at each sampled phase of their laps.
  for(const vessel of bayFleet){
    const hull=objects.find(o=>o.id===vessel.id),start=bayPose(vessel,0);
    const reach=radius+Math.hypot(hull.size[0],hull.size[2])/2;
    for(let k=0;k<720;k++){
      const pos=bayPose(vessel,k*fleetChart.courses[vessel.course].period/720);
      const cx=hull.position[0]+pos.x-start.x,cz=hull.position[2]+pos.z-start.z;
      const yaw=hull.yaw*Math.PI/180+pos.yaw-start.yaw,c=Math.cos(yaw),s=Math.sin(yaw);
      for(const {x,z} of route){
        const dx=x-cx,dz=z-cz;
        if(Math.abs(dz)>reach+traffic || Math.abs(dx)>reach+traffic)continue;
        const u=Math.abs(dx*c-dz*s)-hull.size[0]/2;
        const v=Math.abs(dx*s+dz*c)-hull.size[2]/2;
        const gap=Math.hypot(Math.max(0,u),Math.max(0,v))-radius;
        assert.ok(gap>1,'Traffic crossing at '+[x,z]+' with '+vessel.id);
        traffic=Math.min(traffic,gap);
      }
    }
  }
  t.diagnostic('Minimum sampled distances in metres beneath keel '+underKeel.toFixed(2)+' and to traffic '+traffic.toFixed(2));
});

test('The former trail inlet connects to the bay with water above a submerged bed',()=>{
  const water=objects.filter(o=>o.piece==='coastal-water-visual'&&!o.solid).map(waterPlane);
  for(let z=980;z<=1010;z+=2)for(let x=238;x<=276;x+=2){
    const floor=land(x,z);
    assert.ok(floor.length&&floor.every(p=>p.y< -1.7),'Exposed bank at '+[x,z]);
    assert.ok(water.some(wet=>wet(x,z)),'Missing bay water at '+[x,z]);
  }
});

test('the I-5 cycle bridge follows Exit 8B and has a flush SR-54 side connection',t=>{
  function path(id){
    const prefix='south-bay-coast-bike-'+id+'-';
    const chunks=objects.filter(o=>o.id.startsWith(prefix))
      .sort((a,b)=>Number(a.id.slice(prefix.length))-Number(b.id.slice(prefix.length)));
    const points=[];
    for(const o of chunks){
      assert.ok(o.solid&&o.terrain.surface==='firm'&&!o.terrain.traffic&&!o.terrain.trail);
      assert.equal(o.terrain.columns,2);
      const pts=o.terrain.points.map(p=>world(o,p));
      if(points.length){
        for(const k of [0,1])assert.ok(gap(points.at(k-2),pts[k])<.001,'Gap at '+o.id);
        pts.splice(0,2);
      }
      points.push(...pts);
    }
    return points;
  }
  const bay=path('i5'),river=path('sr54');
  // The branch meets one whole edge of the level T, not just a midpoint.
  const tee=bay.findIndex((p,i)=>i%2===1&&gap(p,river[1])<.001);
  assert.ok(tee>0&&gap(bay[tee+2],river[0])<.001,'Unconnected river path');
  const bed=(x,z)=>Math.max(...land(x,z).map(p=>p.y));
  const piers=objects.filter(o=>o.solid&&o.piece==='bridge-support'&&!o.id.startsWith('south-bay-coast-cycle-'));
  let total=0;
  for(const points of [bay,river]){
    const center=i=>lerp(points.at(i),points.at(i+1),.5);
    let distance=0;
    for(let i=2;i<points.length;i+=2){
      const run=gap(center(i-2),center(i));
      distance+=run;
      assert.ok(Math.abs(center(i)[1]-center(i-2)[1])<.05*run);
      assert.ok(Math.abs(gap(points[i],points[i+1])-3.7)<.001);
      const count=Math.ceil(run*2);
      for(let j=0;j<=count;j++)for(const side of [0,.5,1]){
        const [x,y,z]=lerp(lerp(points[i-2],points[i-1],side),lerp(points[i],points[i+1],side),j/count);
        assert.ok(y>0&&bed(x,z)<=y+.01,'Buried cycle path at '+[x,z]);
        assert.ok(paved(x,z).every(h=>h.id.startsWith('south-bay-coast-bike-')||h.y>y+3),
          'Path conflicts with a road at '+[x,z]);
        if(side!==.5)continue;
        for(const pier of piers){
          const [px,py,pz]=pier.position,[w,h,d]=pier.size;
          if(py>y+2.6||py+h<y||Math.hypot(x-px,z-pz)>2+Math.hypot(w,d)/2)continue;
          const a=pier.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
          const dx=Math.abs((x-px)*c-(z-pz)*s)-w/2,dz=Math.abs((x-px)*s+(z-pz)*c)-d/2;
          assert.ok(Math.hypot(Math.max(dx,0),Math.max(dz,0))>1.85,'Bikeway pier intrusion '+pier.id);
        }
        if(points===bay&&z>=930&&z<=956)assert.ok(y>5.8,'Low cycle bridge in boat channel');
        if(points===bay&&z>=800&&z<=1185){
          // The path follows the outside shoulder, then the foot of the
          // E Street embankment. Its other branch flies over this path.
          const along=dx=>paved(x+dx,z).some(h=>/^south-bay-(?:i5-south-|ramp-i5-e-street-|ramp-e-street-signal-)/.test(h.id));
          const offsets=z<1080?[5,10,14]:[12,16,20,24];
          assert.ok(!along(0)&&offsets.some(along),'Path left shoulder corridor near '+[x,z]);
        }
      }
    }
    assert.ok(distance>(points===bay?640:275));
    for(const k of points===bay?[0,-2]:[-2]){
      const [x,y,z]=center(k);
      assert.ok(Math.abs(y-bed(x,z))<.1,'Step at path end');
    }
    total+=distance;
  }
  const slabs=objects.filter(o=>o.id.startsWith('south-bay-coast-cycle-slab-'));
  assert.equal(slabs.length,(bay.length+river.length)/2-2);
  for(const slab of slabs){
    const [x,y,z]=slab.position;
    const riding=paved(x,z).find(h=>h.id.startsWith('south-bay-coast-bike-'));
    const clearance=riding?.y-(y+slab.size[1]);
    assert.ok(clearance>.03&&clearance<.07,'Cycle slab overlaps riding surface '+slab.id);
  }
  t.diagnostic(total.toFixed(1)+' m of cycleway');
});

test('every vessel completes a lap in wet water deep enough for its installed hull',t=>{
  const waters=objects.filter(o=>o.piece==='coastal-water-visual' && !o.solid).map(waterPlane);
  assert.ok(bayFleet.length>=4, 'Naval, cruise, container and fishing traffic must be represented');
  for(const vessel of bayFleet){
    const hull=objects.find(o=>o.id===vessel.id && o.piece===vessel.piece);
    assert.ok(hull,vessel.id+' missing from installed world');
    const start=bayPose(vessel,0),period=fleetChart.courses[vessel.course].period;
    let shallowest=-Infinity;
    for(let step=0;step<360;step++){
      const pose=bayPose(vessel,period*step/360);
      const cx=hull.position[0]+pose.x-start.x,cz=hull.position[2]+pose.z-start.z;
      const yaw=hull.yaw*Math.PI/180+pose.yaw-start.yaw,cos=Math.cos(yaw),sin=Math.sin(yaw);
      for(const u of [-.5,0,.5])for(const v of [-.5,0,.5]){
        const x=cx+u*hull.size[0]*cos+v*hull.size[2]*sin,z=cz-u*hull.size[0]*sin+v*hull.size[2]*cos;
        assert.ok(waters.some(wet=>wet(x,z)),vessel.id+' left the water at '+[x,z]);
        const heights=land(x,z);
        assert.ok(heights.length, vessel.id+' sailing off the authored sea bed');
        const bed=Math.max(...heights.map(h=>h.y));
        assert.ok(bed<hull.position[1]-.2, vessel.id+' grounds at '+[x,z]+' bed '+bed);
        shallowest=Math.max(shallowest,bed);
      }
    }
    t.diagnostic(vessel.id+' shallowest sampled hull footprint '+shallowest.toFixed(2)+' m');
  }
});

test('both yacht clubs have dry quay access and supported wet slips',()=>{
  const water=objects.filter(o=>o.piece==='coastal-water-visual' && !o.solid).map(waterPlane);
  for(const club of ['marshlight','strand']){
    const prefix='south-bay-club-'+club+'-', quay=objects.find(o=>o.id===prefix+'quay');
    assert.ok(quay?.solid,club+' lost its quay');
    const [qx,,qz]=quay.position;
    assert.ok(land(qx,qz).some(p=>p.y>.1),club+' quay lost its physical bank');
    const slips=objects.filter(o=>o.id.startsWith(prefix+'berth-'));
    assert.ok(slips.length>=2,club+' lost its occupied marina slips');
    for(const hull of slips){
      const [x,y,z]=hull.position, beds=land(x,z);
      assert.ok(beds.length && Math.max(...beds.map(p=>p.y))<y-.2 && water.some(wet=>wet(x,z)),
        hull.id+' must have water and under-keel clearance');
    }
  }
});

test('bay inlets stay open and the marsh meshes have no folded faces',()=>{
  const bed=(x,z)=>Math.max(...land(x,z).map(p=>p.y));
  for(const [x,z] of [[266,674],[248,707],[259,774],[315,1141],[485,1287]]){
    const y=bed(x,z);
    assert.ok(Number.isFinite(y)&&y<-.05,'Blocked tidal inlet at '+[x,z]);
  }
  assert.ok(bed(257,883)>.7 && bed(296,878)<.4,'Keep the clubhouse dry without filling the marsh');
  for(const o of objects.filter(o=>/^south-bay-coast-(?:(?:paradise-)?marsh|slough)-/.test(o.id))){
    const indices=terrainIndices(o.terrain), points=o.terrain.points.map(p=>world(o,p));
    for(let i=0;i<indices.length;i+=3){
      const [a,b,c]=indices.slice(i,i+3).map(j=>points[j]);
      assert.ok((b[2]-a[2])*(c[0]-a[0])>(c[2]-a[2])*(b[0]-a[0]),'Folded marsh face '+o.id+' '+i);
    }
  }
});
