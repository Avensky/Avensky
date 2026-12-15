import test from 'node:test';
import {sweetwaterChannel} from '../src/worldBuilder/generation/southBayCoast.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nativeSouthBaySource} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {landSurvey} from '../src/worldBuilder/generation/landSurvey.ts';
import {buildDrivingMap,interpolate,laneTurn} from '../src/navigation/lanes/drivingLanes.ts';
import {southBayNavigationSection} from '../src/navigation/lanes/southBayNavigation.ts';

const map=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
const {authored_layout:{objects}}=JSON.parse(readFileSync(map,'utf8'));
const roads=new Map(nativeSouthBaySource().roads.map(r=>[r.id,r]));
const high='ramp-i5-sr54-4',low='ramp-i5-sr54-2',approach='i5-south-approach';
const through='i5-south-2',landing='i5-south-3',east='sr54-east-1',west='sr54-west-8',taper='sr54-west-taper';
const eLead='i5-south-e-approach',braid='i5-south-braid',eExit='ramp-i5-e-street';
const fork='ramp-sr54-e-street',shared='ramp-e-street-signal',under='ramp-sr54-i5-landing';
const runout='i5-south-taper',next='i5-south-4';
const focus=[approach,through,eLead,braid,eExit,landing,west,taper,high,low,east,fork,shared,under,runout];
const idOf=object=>southBayNavigationSection(object)?.roadId;
const pavement=new Map();
function deck(id){
  if(!pavement.has(id))pavement.set(id,landSurvey(objects.filter(o=>idOf(o.id)===id)));
  return pavement.get(id);
}
const {lanes}=buildDrivingMap(objects);
const ids=lanes.map(l=>idOf(l.road));

test('The river separates the four-lane mainlines and both I-5 approaches have auxiliary lanes',()=>{
  for(const [id,count] of [[approach,6],['i5-north-5-merge',6],['i5-north-5-taper',5],
      ['ramp-i5-sr54-3',2],['ramp-i5-sr54-1-after-e-merge',2]]){
    const road=roads.get(id);
    assert.equal(road.lanes.forward,count,id);
    assert.ok(road.oneWay && road.lanes.backward===0);
    assert.ok(road.rows.every(r=>Math.min(r[6],r[7])>=count*3.65/2+3-1e-6),id);
  }
  const merge=roads.get('ramp-i5-sr54-3').rows;
  assert.ok(Math.max(...merge.map(p=>p[1]))>merge[1][1]+.5);
  assert.ok(merge[1][1]-merge.at(-2)[1]>10);
  assert.ok(objects.some(o=>o.id==='south-bay-sweetwater-north-bank'&&o.terrain?.surface==='grass'));
  for(let k=1;k<=8;k++)for(const eastbound of [true,false]){
    const id='sr54-'+(eastbound?'east-':'west-')+k,r=roads.get(id);
    assert.equal(r.lanes.forward,4,id);
    assert.ok(r.oneWay&&r.lanes.backward===0);
    for(const p of r.rows){
      assert.ok(Math.min(p[6],p[7])>=10.3-1e-6,id);
      // The first eastbound span is the raised crossing from the west side of I-5.
      if(eastbound&&k===1)continue;
      for(const edge of [-p[6],p[7]]){
        const x=p[0]+edge*p[3],z=p[2]+edge*p[4];
        let nearest=Infinity;
        for(let i=1;i<sweetwaterChannel.length;i++){
          const [u,v]=sweetwaterChannel[i-1],[a,b]=sweetwaterChannel[i];
          const dx=a-u,dz=b-v,t=Math.max(0,Math.min(1,((x-u)*dx+(z-v)*dz)/(dx*dx+dz*dz)));
          const d=Math.hypot(x-u-t*dx,z-v-t*dz)*Math.sign(dx*(z-v)-dz*(x-u));
          if(Math.abs(d)<Math.abs(nearest))nearest=d;
        }
        assert.ok((eastbound?nearest:-nearest)>35,id+' pier or shoulder in channel');
      }
    }
  }
  for(const [i,id] of ids.entries()){
    if(id!=='i5-north-5-merge'&&id!=='i5-north-5-taper'&&id!=='ramp-i5-sr54-3')continue;
    assert.ok(lanes[i].next.length,id+' broken lane transition');
  }
});

test('Southbound I-5 has a six-lane approach and two separate two-lane bridges',t=>{
  for(const [id,count] of [[approach,6],[through,4],[landing,6],[runout,5],[under,2],[fork,1],[shared,2],[west,4],[taper,3],[high,2],[low,2],[east,4]]){
    const road=roads.get(id);
    assert.ok(road?.oneWay,id);
    assert.deepEqual(road.lanes,{forward:count,backward:0},id);
    if([low,high,approach,east,west].includes(id))
      for(const row of road.rows)assert.ok(Math.min(row[6],row[7])>=count*3.65/2+3-1e-6,id);
  }
  const flare=roads.get('i5-south-1').rows.at(-2),mouth=roads.get(approach).rows[1];
  for(const side of [-1,1]){
    const edge=p=>[p[0]+side*p[3]*p[side<0?6:7],p[2]+side*p[4]*p[side<0?6:7]];
    const [x,z]=edge(flare),[u,v]=edge(mouth);
    assert.ok(Math.hypot(u-x,v-z)<.001,'Approach shoulder must line up with its flare');
  }
  const bridge=roads.get(high),rows=bridge.rows.slice(1,-1);
  const crest=Math.max(...rows.map(p=>p[1]));
  assert.ok(bridge.length+roads.get(under).length>450&&crest>=22);
  assert.ok(rows.filter(p=>p[1]===crest).length>=4,'Missing level crest');
  let radius=Infinity,maxGrade=0;
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i],run=Math.hypot(b[0]-a[0],b[2]-a[2]);
    radius=Math.min(radius,run/Math.hypot(b[3]-a[3],b[4]-a[4]));
    maxGrade=Math.max(maxGrade,Math.abs(b[1]-a[1])/run);
  }
  assert.ok(radius>76&&maxGrade<=.08,'Bridge bends or grade are too abrupt');
  const tail=roads.get(under).rows;
  assert.ok(Math.abs(tail.at(-2)[1]-tail.at(-3)[1])<.01,'Return must level before meeting I-5');
  // Probe each installed deck on its own. A single uppermost-surface query
  // would lose the lower bridge and could miss a false connection.
  let overlap=0,minimumGap=Infinity;
  for(let x=228;x<=278;x+=.5)for(let z=797;z<=854;z+=.5){
    const upper=deck(high)(x,z),lower=deck(low)(x,z);
    if(upper===undefined||lower===undefined)continue;
    overlap++;
    minimumGap=Math.min(minimumGap,upper-lower);
  }
  assert.ok(overlap>500&&minimumGap>8.5,'Expected separated high and low flyovers');
  t.diagnostic(JSON.stringify({crest,radius,maxGrade,overlap,minimumGap}));
});

test('Each approach lane can reach both exits and the return lands downstream of the split',()=>{
  const entry='i5-south-1',expected=new Map([
    [approach,[through,through,through,through,low,low]],
    [through,Array(4).fill(eLead)],[eLead,[braid,braid,braid,braid,eExit,eExit]],
    [braid,Array(4).fill(landing)],[eExit,[shared,shared]],
    [shared,['e-street-bridge','e-street-west']],[fork,[shared]],[under,[landing,landing]],
    [landing,Array(6).fill(runout)],[runout,[next,next,next,next,'ramp-h-i5-off-s']],
    [high,[under,under,fork]],[low,[east,east]],
    [west,Array(4).fill(taper)],[taper,Array(3).fill(high)]
  ]);
  for(const [road,targets] of expected){
    const changes=lanes.flatMap((lane,i)=>ids[i]===road?lane.next.filter(j=>ids[j]!==road).map(j=>ids[j]):[]);
    assert.deepEqual(changes.sort(),targets.slice().sort(),road);
  }
  for(const road of focus){
    assert.ok(ids.includes(road),road);
    for(const [i,lane] of lanes.entries())if(ids[i]===road)assert.ok(lane.next.length,'Stranded '+road+' lane '+i);
  }
  const entries=lanes.flatMap((l,i)=>ids[i]===high?l.next.filter(j=>ids[j]===under):[]);
  assert.equal(entries.length,2);
  for(const start of entries){
    const seen=new Set([start]);
    for(const i of seen)if([under,landing,runout].includes(ids[i]))for(const j of lanes[i].next)seen.add(j);
    assert.ok([...seen].some(i=>ids[i]===next),'Return fails to reach I-5 through lanes');
    assert.ok(![...seen].some(i=>[eExit,shared,fork].includes(ids[i])),'False E Street connection under the bridge');
  }
  const starts=lanes.flatMap((l,i)=>ids[i]===entry?l.next.filter(j=>ids[j]===approach):[]);
  const exits=lanes.flatMap((l,i)=>ids[i]===approach?l.next.filter(j=>ids[j]===low):[]);
  assert.equal(new Set(starts).size,4);
  assert.equal(new Set(exits).size,2);
  for(const start of starts){
    const seen=new Set([start]);
    for(const i of seen)if(ids[i]===approach)for(const j of lanes[i].next)seen.add(j);
    for(const exit of exits)assert.ok(seen.has(exit),'Unreachable auxiliary lane from '+start);
    // Follow the legal lane graph from upstream. Testing only on the ramp
    // would miss a branch unreachable after the straight approach is fitted.
    const toE=new Set([start]);
    for(const i of toE)if([approach,through,eLead,eExit,shared].includes(ids[i])){
      for(const j of lanes[i].next)toE.add(j);
    }
    for(const target of ['e-street-bridge','e-street-west']){
      assert.ok([...toE].some(i=>ids[i]===target),'Unreachable '+target+' from '+start);
    }
  }
});

test('Both wheel tracks remain on their own installed deck through every permitted southbound movement',t=>{
  let samples=0,maxDelta=0;
  function trace(points,from,to) {
    for(let k=1;k<points.length;k++){
      const a=points[k-1],b=points[k],dx=b.x-a.x,dz=b.z-a.z;
      const run=Math.hypot(dx,dz),count=Math.ceil(run/.5);
      if(run<1e-7)continue;
      for(let j=0;j<=count;j++)for(const offset of [-.85,.85]){
        const p=interpolate(a,b,j/count),x=p.x-offset*dz/run,z=p.z+offset*dx/run;
        const delta=Math.min(...[from,to].map(id=>Math.abs((deck(id)(x,z)??Infinity)-p.y)));
        assert.ok(delta<=.03,from+' → '+to+' at '+x+', '+z+' differs by '+delta);
        samples++;
        maxDelta=Math.max(maxDelta,delta);
      }
    }
  }
  for(const [i,lane] of lanes.entries())if(focus.includes(ids[i])){
    trace([lane.start,lane.end],ids[i],ids[i]);
    for(const j of lane.next)trace([lane.end,...laneTurn(lane,lanes[j])],ids[i],ids[j]);
  }
  assert.ok(samples>30000);
  t.diagnostic(JSON.stringify({samples,maxDelta}));
});

test('the westbound lane drops and southbound merge steer gradually through each socket',t=>{
  let westPeak=0,southPeak=0,drops=0;
  for(const [i,a] of lanes.entries()) {
    const westward=ids[i]===west||ids[i]===taper;
    if(!westward && ![approach,eLead,landing,runout].includes(ids[i]))continue;
    const heading=Math.atan2(a.end.x-a.start.x,a.end.z-a.start.z);
    for(const j of a.next){
      if(ids[i]!==ids[j] && !(ids[i]===landing&&ids[j]===runout) && !westward)continue;
      const b=lanes[j];
      if(westward&&ids[i]!==ids[j])drops++;
      let previous=a.end;
      for(const point of [...laneTurn(a,b),b.end]){
        const dx=point.x-previous.x,dz=point.z-previous.z;
        previous=point;
        if(Math.hypot(dx,dz)<1e-6)continue;
        const angle=Math.acos(Math.cos(Math.atan2(dx,dz)-heading))*180/Math.PI;
        if(westward)westPeak=Math.max(westPeak,angle);
        else southPeak=Math.max(southPeak,angle);
      }
    }
  }
  t.diagnostic(JSON.stringify({westPeak,southPeak,drops}));
  assert.equal(drops,7);
  assert.ok(westPeak<12 && southPeak<26);
});
