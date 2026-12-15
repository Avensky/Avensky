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
const northPair='ramp-i5-sr54-1-after-e-merge',merged='sr54-east-2';
const northTurn='ramp-i5-sr54-1',eastTurn='e-street-to-sr54-east';
const focus=[approach,through,eLead,braid,eExit,landing,west,taper,high,low,east,northTurn,eastTurn,northPair,merged,fork,shared,under,runout];
const idOf=object=>southBayNavigationSection(object)?.roadId;
const pavement=new Map();
function deck(id){
  if(!pavement.has(id))pavement.set(id,landSurvey(objects.filter(o=>idOf(o.id)===id)));
  return pavement.get(id);
}
const {lanes}=buildDrivingMap(objects);
const ids=lanes.map(l=>idOf(l.road));

test('the westbound hill shares the grade until the outside wheels clear the fork',()=>{
  // Sweep the tyre band around the native replay's former 36 cm drop.
  const hill=deck('ramp-i5-sr54-3'),road=deck('sr54-west-7');
  let samples=0;
  for(let x=528;x<550;x+=.25)for(let d=-1;d<=1;d+=.5){
    const z=756.6-(x-533)*.45+d,a=hill(x,z),b=road(x,z);
    if(a===undefined||b===undefined)continue;
    assert.ok(Math.abs(a-b)<.04,'hill lip at '+[x,z]);
    samples++;
  }
  assert.ok(samples>150);
});

test('Installed Sweetwater ramps stay smooth through packed road section boundaries', t=>{
  const bends={};
  for(const id of [high,low,west,taper,east,merged,eExit,shared,under,fork,northPair,northTurn,
      'ramp-i5-sr54-3','e-street-to-i5-north',eastTurn]){
    const chunks=objects.filter(o=>idOf(o.id)===id).sort((a,b)=>
      southBayNavigationSection(a.id).startStation-southBayNavigationSection(b.id).startStation);
    const rows=chunks.flatMap(o=>{
      assert.equal(o.yaw,0);
      const pts=o.terrain.points.map(p=>p.map((v,i)=>v*o.size[i]+o.position[i]));
      // Drop the entrance cap or the previous chunk's duplicate boundary.
      const end=southBayNavigationSection(o.id).last ? pts.length-2 : pts.length;
      const centers=[];
      for(let k=2;k<end;k+=2)centers.push(pts[k].map((v,i)=>(v+pts[k+1][i])/2));
      return centers;
    });
    assert.ok(rows.length>=3,id+' has no curve');
    const headings=rows.slice(1).map(([x,,z],i)=>Math.atan2(z-rows[i][2],x-rows[i][0]));
    const turn=Math.max(...headings.slice(1).map((h,i)=>Math.acos(Math.cos(h-headings[i]))*180/Math.PI));
    // The two long lane-change chords on the east landing cannot be split
    // without losing I-805 access. Their own bend limit is slightly wider.
    const limit=id===east ? 5.5 : id===high||id===shared ? 3 :
      id===eastTurn||id===taper||id==='e-street-to-i5-north' ? 4.75 : 4;
    assert.ok(turn<limit,id+' turns '+turn+' degrees at one deck joint');
    bends[id]=Number(turn.toFixed(2));
  }
  t.diagnostic('Maximum heading change by road (degrees) '+JSON.stringify(bends));
});

test('The river separates the four-lane mainlines and both I-5 approaches have auxiliary lanes',()=>{
  for(const [id,count] of [[approach,6],['i5-north-5-merge',6],['i5-north-5-taper',5],
      ['ramp-i5-sr54-3',2]]){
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
    if(id===east)continue; // The two-lane crossing is checked at the levee below.
    assert.equal(r.lanes.forward,4,id);
    assert.ok(r.oneWay&&r.lanes.backward===0);
    for(const p of r.rows){
      assert.ok(Math.min(p[6],p[7])>=10.3-1e-6,id);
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

test('Two pairs meet level on the south bank, with one continuous lane per vehicle path',()=>{
  const crest=roads.get(merged).rows[1];
  const at=(p,d)=>[p[0]+p[3]*d,p[1],p[2]+p[4]*d];
  const matches=(a,b)=>assert.ok(a.every((n,k)=>Math.abs(n-b[k])<.001),a+' vs '+b);
  const bridgeEnd=roads.get(low).rows.at(-2),bridgeStart=roads.get(east).rows[1];
  for(const d of [-6.65,6.65])matches(at(bridgeEnd,d),at(bridgeStart,d));
  const arrivals=[];
  for(const [id,side] of [[east,-1],[northPair,1]]){
    const r=roads.get(id),end=r.rows.at(-2);
    assert.deepEqual(r.lanes,{forward:2,backward:0});
    assert.ok(r.oneWay&&r.to===roads.get(merged).from);
    assert.equal(r.width,13.3);
    for(const p of r.rows){
      assert.ok(p[side<0?6:7]>=6.65-1e-6,'Keep the full outside shoulder on '+id);
      const inner=p[side<0?7:6];
      assert.ok(inner>=3.65 && (inner>=6.65-1e-6 || r.length-p[5]<37),id);
    }
    for(const d of [-1.825,1.825])matches(at(end,d),at(crest,side*3.65+d));
    matches(at(end,-side*3.65),at(crest,0));
    matches(at(end,side*6.65),at(crest,side*10.3));
    const incoming=lanes.flatMap((l,i)=>ids[i]===id?l.next.filter(j=>ids[j]!==id):[]);
    assert.deepEqual(incoming.map(j=>ids[j]),[merged,merged]);
    for(const j of incoming){
      const p=lanes[j].start;
      assert.ok(side*((p.x-crest[0])*crest[3]+(p.z-crest[2])*crest[4])>0,'Lane crosses the join');
      arrivals.push(j);
    }
  }
  assert.equal(new Set(arrivals).size,4);
});

test('I-5 north and E Street feed separate lanes and the installed taper has no gap',t=>{
  const receiver=roads.get(northPair).rows[1];
  const laneSide=p=>(p.x-receiver[0])*receiver[3]+(p.z-receiver[2])*receiver[4];
  const seam=[];
  for(const [id,sign] of [[northTurn,-1],[eastTurn,1]]){
    const end=roads.get(id).rows.at(-2);
    const target=receiver.slice(0,3);
    target[0]+=sign*1.825*receiver[3];target[2]+=sign*1.825*receiver[4];
    assert.ok(target.every((n,k)=>Math.abs(n-end[k])<.001),id+' misses its receiving lane');
    const joins=lanes.flatMap((l,i)=>ids[i]===id?l.next.filter(j=>ids[j]!==id):[]);
    assert.deepEqual(joins.map(j=>ids[j]),[northPair],id);
    assert.ok(sign*laneSide(lanes[joins[0]].start)>1.5,id+' crosses the incoming pair');
    // Compare the fitted edges across all chunks, including the end cap.
    // Each pair of adjacent chunks repeats the shared boundary exactly once.
    const tails=objects.filter(o=>idOf(o.id)===id).sort((a,b)=>
      southBayNavigationSection(b.id).startStation-southBayNavigationSection(a.id).startStation);
    const points=tails.flatMap((tail,j)=>{
      assert.equal(tail.yaw,0);
      return tail.terrain.points.filter((_,i)=>i%2===(sign<0?1:0))
        .map(p=>p.map((v,i)=>v*tail.size[i]+tail.position[i])).reverse().slice(j?1:0);
    });
    seam.push(points);
  }
  let maxGap=0,span=0;
  for(const [i,p] of seam[0].entries()){
    if(p[2]>1013)break;
    const q=seam[1][i];
    maxGap=Math.max(maxGap,Math.hypot(...p.map((v,k)=>v-q[k])));
    span=p[2]-seam[0][0][2];
  }
  assert.ok(span>37&&maxGap<.001,'Fitted ramp edge gap '+maxGap+' over '+span+' m');
  t.diagnostic(JSON.stringify({span,maxGap}));
});

test('Looking south, the trolley and northbound ramps sit east of I-5 and the return sits west',t=>{
  const turn='ramp-i5-sr54-1',on='e-street-to-i5-north';
  const rail=objects.find(o=>o.piece==='trolley-track'&&o.id.startsWith('south-bay-river-trolley-')
    &&Math.abs(o.position[2]-1045)<5);
  assert.ok(rail);
  const [x,,z]=rail.position;
  let edge=x-rail.size[2]/(2*Math.abs(Math.sin(rail.yaw*Math.PI/180)));
  // This transect is upstream of the braid. Test whole pavement widths,
  // so a displaced shoulder cannot silently cover the next carriageway.
  for(const id of [turn,on,'i5-north-4',braid,eExit,under]){
    let left=Infinity,right=-Infinity;
    const surface=deck(id);
    for(let k=2000;k<4400;k++)if(surface(k/10,z)!==undefined){
      left=Math.min(left,k/10);right=Math.max(right,k/10);
    }
    assert.ok(left<right&&right<edge,id+' missing or out of order at z='+z);
    edge=left;
  }
  // Farther south E Street crosses above the exit before the two change sides.
  const upper=deck(on),lower=deck(turn);
  let samples=0,minimum=Infinity;
  for(let i=3800;i<4100;i++)for(let j=10700;j<=11400;j++){
    const a=upper(i/10,j/10),b=lower(i/10,j/10);
    if(a===undefined||b===undefined)continue;
    samples++;
    minimum=Math.min(minimum,a-b);
  }
  assert.ok(samples>5000&&minimum>5.4,'Missing or obstructed E Street overpass');
  t.diagnostic(JSON.stringify({samples,minimumDeckSeparation:minimum}));
});

test('Both lanes on each I-5 approach reach SR-54 and both I-805 directions after the join',()=>{
  const corridor=[low,east,northPair,merged,'sr54-east-3','sr54-east-4','sr54-east-5',
    'ramp-i805-sr54-5','ramp-i805-sr54-6'];
  for(const entry of [low,northPair]){
    const starts=lanes.flatMap((l,i)=>ids[i]!==entry?l.next.filter(j=>ids[j]===entry):[]);
    assert.equal(new Set(starts).size,2);
    for(const start of starts){
      const seen=new Set([start]);
      for(const i of seen)if(corridor.includes(ids[i]))for(const j of lanes[i].next)seen.add(j);
      for(const target of ['sr54-east-6','i805-north-7','i805-south-7'])
        assert.ok([...seen].some(i=>ids[i]===target),entry+' lane '+start+' cannot reach '+target);
    }
  }
});

test('Southbound I-5 has a six-lane approach and two separate two-lane bridges',t=>{
  for(const [id,count] of [[approach,6],[through,4],[landing,6],[runout,5],[under,2],[fork,1],[shared,2],[west,4],[taper,3],[high,2],[low,2],[east,2],[merged,4]]){
    const road=roads.get(id);
    assert.ok(road?.oneWay,id);
    assert.deepEqual(road.lanes,{forward:count,backward:0},id);
    if([low,high,approach,merged,west].includes(id))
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
