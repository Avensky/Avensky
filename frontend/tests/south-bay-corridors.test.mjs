import {centralDistricts} from "../../scripts/central-san-diego.mjs";
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import installed from '../../avenlab-server/src/assets/blocks/binational_practice_colliders.json' with {type:'json'};
import source from '../src/worldBuilder/generation/southBayCorridors.json' with {type:'json'};
import {applyHStreetCrossing} from '../src/worldBuilder/generation/southBayHStreet.mjs';
import {applyEStreetBraid} from '../src/worldBuilder/generation/southBayEStreet.mjs';
import {adaptSouthBayRoads, nativeSouthBaySource} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {layoutShapeCount, layoutShapeLimit, MAX_LAYOUT_BYTES, MAX_LAYOUT_OBJECTS, MAX_LAYOUT_PARTS, parseLayout} from '../src/worldBuilder/document/layoutDocument.ts';
import {terrainIndices} from '../src/worldBuilder/document/terrainGrid.ts';
import {buildDrivingMap} from '../src/navigation/lanes/drivingLanes.ts';
import {lanePath, projectLane} from '../src/navigation/lanes/laneRoute.ts';
import {southBayNavigationSection} from '../src/navigation/lanes/southBayNavigation.ts';

// These independent fingerprints were captured from main f378be1f and the
// accepted green study ea4cb147 before the native adapter was implemented.
// Recomputed the two preserved subsets from dffbd35f with just the five
// bay-strand strips removed. The replacement strips have their own check.
const expected={
  coronado:'2bb1d62fe6951b50d2a1cbbb9d800023ff6422279d7ea0b514117c1320120596',
  strand:'fa9046c03403436c3581b83bf6d27c64c384f43308c76baa0c977aa7d9bfb73d',
  // Includes only the five additional I-5 / SR-905 ribbon corrections
  // independently pinned in binational-i5-sr905.test.mjs.
  retainedWorld:'3db68c7e2e962df48e8b1b17eac79ad8b27ee4617b036124291cdbae86b31e4b',
  retainedSpawns:'11a47ddc211546be7bb8b0c59b7363cf1f9abfc0bf9dc2a2ef2905cbba52bfba',
  spawnIdentities:'bb25e6a45c5793e9e22f453a277d73568042a6dac83e7315f2d4551a45867091',
  geometry:'03b553038f8d00a417da36a55efdbfff1ce1510b95ad12ad3d6b4580a5a24998',
  navigation:'386725ee11e76ad58ab0b0587c10637b0584808e3bcfb5680460f0eb605dbfa7',
};
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'
  ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const digest=value=>createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const pick=(value,fields)=>Object.fromEntries(fields.filter(key=>value[key]!==undefined).map(key=>[key,value[key]]));
const layout=installed.authored_layout;
const nativeSource=nativeSouthBaySource();
const roads=new Map(nativeSource.roads.map(road=>[road.id,road]));
const adapted=adaptSouthBayRoads(),physicalRoads=new Map(adapted.roads.map(road=>[road.id,road]));
const edges=new Map(nativeSource.edges.map(edge=>[edge.id,edge]));
let graph;
const nativeGraph=()=>graph??=buildDrivingMap(layout.objects);

test('the native South Bay source preserves the accepted road geometry and directed movement records',()=>{
  assert.equal(source.source.sha256,'ea4cb147d4656c3402e298b2c4a4a754f2e1aa85df52066b2a2928d716ea9a0a');
  assert.equal(source.roads.length,135);
  assert.equal(source.roads.filter(road=>road.kind==='ramp').length,39);
  assert.equal(digest(source.roads.map(road=>pick(road,['id','name','kind','points','width','lanes','oneWay','from','to']))),expected.geometry);
  const fields={nodes:['id','position','kind'],edges:['id','roadId','from','to','points','length'],
    connections:['from','to','fromEdge','toEdge','via','kind'],
    routes:['id','label','from','to','roadIds','edgeIds','steps','length']};
  assert.equal(digest(Object.fromEntries(Object.entries(fields).map(([key,names])=>[key,source[key].map(row=>pick(row,names))]))),expected.navigation);
});


test('the H Street vertical profile preserves the original pavement footprint and street connections', () => {
  const baseline = applyEStreetBraid(applyHStreetCrossing(source));
  const profiledRoads = new Map(baseline.roads.map(road => [road.id, road]));
  const profiles = new Map(baseline.hStreetProfile.map(profile => [profile.roadId, profile]));
  assert.deepEqual([...profiles.keys()].sort(), ['i5-north-2', 'i5-south-4', 'street-1', 'street-2']);
  for (const original of source.roads) {
    const current = profiledRoads.get(original.id);
    const profile = profiles.get(original.id);
    if (!profile) {
      // Each E Street merge splits its receiving road into two consecutive pieces.
      if (['i5-north-4', 'ramp-i5-sr54-1'].includes(original.id) && profiledRoads.has(original.id + '-after-e-merge')) {
        const tail = profiledRoads.get(original.id + '-after-e-merge');
        assert.equal(current.to, tail.from);
        assert.equal(current.from, original.from);
        assert.equal(tail.to, original.to);
        assert.equal(current.length + tail.length, original.length);
        assert.deepEqual(current.points.at(-1), tail.points[0]);
        assert.deepEqual([...current.points, ...tail.points.slice(1)], original.points);
        const originalRows = [...current.rows.slice(0, -1), ...tail.rows.slice(2).map(row => {
          const copy = row.slice();
          copy[5] += current.length;
          return copy;
        })];
        assert.equal(originalRows.length, original.rows.length);
        for (const [i, row] of originalRows.entries()) {
          assert.deepEqual(row.filter((_, k) => k !== 5), original.rows[i].filter((_, k) => k !== 5));
          assert.ok(Math.abs(row[5] - original.rows[i][5]) < 1e-7);
        }
        continue;
      }
      assert.deepEqual(current, original, 'Undeclared native source change on ' + original.id);
      continue;
    }
    assert.deepEqual({...current, points: original.points, rows: original.rows}, original);
    assert.equal(current.points.length, original.points.length);
    assert.equal(current.rows.length, original.rows.length);
    const changed = [];
    let maxChange = 0;
    for (const [i, row] of current.rows.entries()) {
      const previous = original.rows[i];
      assert.deepEqual(row.filter((_, k) => k !== 1), previous.filter((_, k) => k !== 1));
      const delta = Math.abs(row[1] - previous[1]);
      if (delta > 1e-8) changed.push(i);
      maxChange = Math.max(maxChange, delta);
    }
    assert.deepEqual(changed, profile.changedRows);
    assert.ok(maxChange > 0 && maxChange <= 10, original.id + ' profile adjustment ' + maxChange + ' m');
    assert.ok(Math.abs(maxChange - profile.maximumHeightChange) < 1e-7);
    for (const [i, point] of current.points.entries()) {
      assert.deepEqual([point[0], point[2]], [original.points[i][0], original.points[i][2]]);
      assert.ok(Math.abs(point[1] - current.rows[i + 1][1]) < 1e-7);
    }
  }
});

test('native junction and Coronado-clearance corrections are explicit and bounded; every other source row stays intact',t=>{
  const approved=new Set(['bonita-i805-forward-signal','bonita-i805-reverse-signal','sweetwater-center','swc-gotham','mall-southwest']);
  const junctions=new Map(adapted.corrections.junctions.map(c=>[c.roadId,c]));
  const clearances=new Map(adapted.corrections.clearances.map(c=>[c.roadId,c]));
  assert.deepEqual([...physicalRoads.keys()],[...roads.keys()]);
  assert.deepEqual([...clearances.keys()],['i5-south-1']);
  let exactRows=0,changedRows=0,maximumHeightChange=0,maximumCenterShift=0;
  for(const road of adapted.roads){
    const old=roads.get(road.id),junction=junctions.get(road.id),clearance=clearances.get(road.id);
    assert.deepEqual(pick(road,['id','name','kind','width','lanes','oneWay','from','to','length']),
      pick(old,['id','name','kind','width','lanes','oneWay','from','to','length']));
    assert.equal(road.rows.length,old.rows.length);
    if(junction){
      assert.ok(!['ramp','freeway'].includes(road.kind));
      assert.ok(junction.junctions.every(id=>approved.has(id)));
      assert.ok(junction.blendMetres<=45&&junction.landingMetres<=14&&junction.gradeLimit<=.12);
    }
    const actualHeightRows=[],actualClearanceRows=[];
    for(const [i,row] of road.rows.entries()){
      const before=old.rows[i],dy=Math.abs(row[1]-before[1]),dxz=Math.hypot(row[0]-before[0],row[2]-before[2]);
      if(junction){
        const within=junction.junctions.includes(road.from)&&row[5]<junction.blendMetres
          ||junction.junctions.includes(road.to)&&road.length-row[5]<junction.blendMetres;
        assert.deepEqual(row.filter((_,k)=>k!==1),before.filter((_,k)=>k!==1));
        if(!within)assert.equal(row[1],before[1],`${road.id} changed outside its documented junction approach`);
        assert.ok(dy<=.72,`${road.id} unreviewed height correction ${dy} m`);
        if(dy>1e-8)actualHeightRows.push(i);
      }else if(clearance){
        assert.deepEqual(pick(row,['1','3','4','5','6']),pick(before,['1','3','4','5','6']));
        assert.ok(dxz<=1+1e-9&&before[7]-row[7]<=1.4+1e-9&&row[7]<=before[7]);
        assert.ok(row[6]+row[7]>=road.lanes.forward*3.65+.5,'Keep every lane plus shoulder clearance');
        if(dxz>1e-8||Math.abs(row[7]-before[7])>1e-8)actualClearanceRows.push(i);
      }else assert.deepEqual(row,before,`${road.id} row ${i} has an undeclared native change`);
      if(dy>1e-8||dxz>1e-8||row[7]!==before[7])changedRows++;else exactRows++;
      maximumHeightChange=Math.max(maximumHeightChange,dy);maximumCenterShift=Math.max(maximumCenterShift,dxz);
      if(i){
        const prior=road.rows[i-1],run=Math.hypot(row[0]-prior[0],row[2]-prior[2]),grade=['ramp','freeway'].includes(road.kind)?.08:.12;
        assert.ok(Math.abs(row[1]-prior[1])<=grade*run+1e-6,`${road.id} native grade exceeds ${grade}`);
      }
    }
    if(junction)assert.deepEqual(actualHeightRows,junction.changedRows);
    if(clearance)assert.deepEqual(actualClearanceRows,clearance.changedRows);
  }
  t.diagnostic(JSON.stringify({exactRows,changedRows,maximumHeightChange,maximumCenterShift,
    corrections:adapted.corrections,scope:'Only declared native adapter rows change. Full native join/headroom validation remains a separate physical gate.'}));
});

test('the installed expansion preserves Coronado and existing start identities within unchanged native limits',t=>{
  const protectedObjects=layout.objects.filter(object=>object.id.startsWith('bay-')||object.id==='coronado-village-apron')
    .sort((a,b)=>a.id.localeCompare(b.id));
  assert.equal(protectedObjects.length,25);
  const strand=o=>/^bay-strand-[0-4]$/.test(o.id);
  assert.equal(digest(protectedObjects.filter(strand)),expected.strand,'Silver Strand alignment changed');
  assert.equal(digest(protectedObjects.filter(o=>!strand(o))),expected.coronado,
    'The bridge, parapets, piers, village and repaired landing must be unchanged');
  // Check the original 1,083-object digest separately from the exact additive recipe.
  const additions=new Set(centralDistricts().map(object=>object.id));
  assert.equal(layout.objects.filter(o=>additions.has(o.id)).length,additions.size);
  const retainedWorld=layout.objects.filter(object=>!additions.has(object.id)&&!object.id.startsWith('binational-land-')
    &&!object.id.startsWith('bi-i5-2-')&&!object.id.startsWith('south-bay-')).sort((a,b)=>a.id.localeCompare(b.id));
  assert.equal(retainedWorld.length,1083);
  const repairedApproaches=new Set(['bin-downtown-feeder-1','bin-ib-palm-0']);
  // The only change to Horton replaces one straight curb with two short
  // returns. Verify the cut, then fingerprint every other field as before.
  const curb=retainedWorld.find(o=>o.id==="bin-horton-back-cross-0-0-1");
  assert.equal(curb.parts.length,2);
  for(const [i,p] of curb.parts.entries()){
    assert.equal(p.solid,true);
    assert.equal(p.shape,"box");
    assert.deepEqual(p.size.slice(1),[1,1]);
    assert.deepEqual(p.position.slice(1),[.5,0]);
    assert.ok(Math.abs(p.size[0]*curb.size[0]-.9152)<.00001);
    assert.ok(Math.abs(p.position[0]*curb.size[0]-(i?1:-1)*6.8576)<.00001);
  }
  const exact=retainedWorld.filter(object=>!repairedApproaches.has(object.id)).map(o=>o===curb
    ? {...o,parts:[{shape:"box",position:[0,.5,0],size:[1,1,1],solid:true}]} : o);
  assert.equal(exact.length,1081);
  assert.equal(digest(exact.filter(o=>!strand(o))),expected.retainedWorld,
    'Every baseline object outside the documented land/I-5 replacement and the named approach and Strand repairs is preserved, including private assets, garages and trolley content');
  for(const id of repairedApproaches){
    const object=retainedWorld.find(object=>object.id===id);
    assert.ok(object?.solid&&object.terrain?.surface==='firm',`${id} must remain an installed driving surface under its existing identity`);
  }
  assert.equal(digest(layout.spawns.filter(pad=>pad.id!=='spawn-i5-2')),expected.retainedSpawns,
    'Only the optional start on the replaced I-5 section is allowed to move');
  assert.equal(digest(layout.spawns.map(pad=>Object.fromEntries(Object.entries(pad)
    .filter(([key])=>key!=='position'&&key!=='yaw')))),expected.spawnIdentities);
  assert.doesNotThrow(()=>parseLayout(layout));
  assert.equal(new Set(layout.objects.map(object=>object.id)).size,layout.objects.length);
  assert.equal(MAX_LAYOUT_OBJECTS,3584);
  assert.equal(MAX_LAYOUT_PARTS,20480);
  assert.equal(MAX_LAYOUT_BYTES,8*1024*1024);
  const shapes=layoutShapeCount(layout.objects),bytes=Buffer.byteLength(JSON.stringify(installed));
  assert.ok(layout.objects.length<=MAX_LAYOUT_OBJECTS);
  assert.equal(layoutShapeLimit({...layout,map_id:'coastal_district'}),MAX_LAYOUT_PARTS);
  const installedLimit=layoutShapeLimit(layout);
  assert.ok(shapes<=installedLimit,`${shapes} native shapes`);
  assert.ok(bytes<=MAX_LAYOUT_BYTES,`${bytes} bytes`);
  for(const road of nativeSource.roads)assert.ok(layout.objects.some(object=>southBayNavigationSection(object.id)?.roadId===road.id),`${road.id} lacks installed pavement and navigation metadata`);
  t.diagnostic(JSON.stringify({objects:layout.objects.length,shapes,bytes,protectedCoronadoObjects:protectedObjects.length}));
});

function pavementIndex(objects){
  const grid=new Map(),cell=32,triangles=[];
  for(const object of objects){
    if(!object.solid||object.terrain?.surface!=='firm')continue;
    const yaw=object.yaw*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
    const vertices=object.terrain.points.map(point=>{
      const [x,y,z]=point.map((value,i)=>value*object.size[i]);
      return [object.position[0]+c*x+s*z,object.position[1]+y,object.position[2]-s*x+c*z];
    });
    const indices=terrainIndices(object.terrain);
    for(let i=0;i<indices.length;i+=3){
      const [a,b,c]=indices.slice(i,i+3).map(index=>vertices[index]);
      const dx=b[0]-a[0],dz=b[2]-a[2],ex=c[0]-a[0],ez=c[2]-a[2],det=dx*ez-dz*ex;
      if(Math.abs(det)<1e-10)continue;
      const triangle={a,b,c,dx,dz,ex,ez,det,id:object.id,row:Math.floor(indices[i]/object.terrain.columns),side:(i/3)%2,
        bounds:[Math.min(a[0],b[0],c[0]),Math.min(a[2],b[2],c[2]),Math.max(a[0],b[0],c[0]),Math.max(a[2],b[2],c[2])]};
      triangles.push(triangle);
      for(let x=Math.floor(Math.min(a[0],b[0],c[0])/cell);x<=Math.floor(Math.max(a[0],b[0],c[0])/cell);x++)
        for(let z=Math.floor(Math.min(a[2],b[2],c[2])/cell);z<=Math.floor(Math.max(a[2],b[2],c[2])/cell);z++){
          const key=x+','+z;if(!grid.has(key))grid.set(key,[]);grid.get(key).push(triangle);
        }
    }
  }
  function support(x,y,z,accept=()=>true){
    let best=null;
    for(const face of grid.get(Math.floor(x/cell)+','+Math.floor(z/cell))??[]){
      if(!accept(face))continue;
      const {a,b,c,dx,dz,ex,ez,det}=face;
      const u=((x-a[0])*ez-(z-a[2])*ex)/det,v=((z-a[2])*dx-(x-a[0])*dz)/det;
      // Native terrain coordinates are serialized to seven decimal places.
      // Allow 0.1 mm at a triangle edge, independently of the 3 cm height gate.
      const epsilon=.0001*Math.max(Math.hypot(dx,dz),Math.hypot(ex,ez),Math.hypot(ex-dx,ez-dz))/Math.abs(det);
      if(u< -epsilon||v< -epsilon||u+v>1+epsilon)continue;
      const surface=a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]),error=Math.abs(surface-y);
      if(!best||error<best.error)best={error,y:surface,id:face.id};
    }
    return best;
  }
  function query([x0,z0,x1,z1]){
    const result=new Set();
    for(let x=Math.floor(x0/cell);x<=Math.floor(x1/cell);x++)for(let z=Math.floor(z0/cell);z<=Math.floor(z1/cell);z++)
      for(const face of grid.get(x+','+z)??[])if(face.bounds[0]<=x1&&face.bounds[2]>=x0&&face.bounds[1]<=z1&&face.bounds[3]>=z0)result.add(face);
    return result;
  }
  return {support,query,triangles};
}

let actualPavement,originalPavement;
const nativePavement=()=>actualPavement??=pavementIndex(layout.objects);
const acceptedPavement=()=>originalPavement??=pavementIndex(adapted.roads.map(road=>({
  id:road.id,solid:true,yaw:0,position:[0,0,0],size:[1,1,1],terrain:{surface:'firm',columns:2,
    points:road.rows.flatMap(([x,y,z,nx,nz,,left,right])=>[[x-nx*left,y,z-nz*left],[x+nx*right,y,z+nz*right]])},
})));

test('the explicitly migrated I-5 starting pad remains on its new pavement and correct directed lane',()=>{
  const pad=layout.spawns.find(pad=>pad.id==='spawn-i5-2');
  assert.ok(pad);
  const [x,y,z]=pad.position,hit=nativePavement().support(x,y-.12,z);
  assert.ok(hit&&hit.error<=.03,JSON.stringify({pad,hit,authoredStartOffset:.12}));
  const dx=Math.sin(pad.yaw*Math.PI/180),dz=Math.cos(pad.yaw*Math.PI/180);
  const candidates=nativeGraph().lanes.map((lane,index)=>({lane,position:projectLane(lane,index,{x,y,z})}))
    .filter(({lane,position})=>southBayNavigationSection(lane.road)?.roadId.startsWith('i5-')&&position.distance<4
      &&dx*(lane.end.x-lane.start.x)+dz*(lane.end.z-lane.start.z)>0);
  assert.ok(candidates.length,'The moved optional pad must face a supported I-5 travel lane');
});

test('the actual native triangles support both wheel tracks and shoulders across every native reference row and midpoint',t=>{
  const {support}=nativePavement(),reference=acceptedPavement().support;let samples=0,maximumHeightError=0,maximumRowHeightDifference=0;
  for(const road of adapted.roads){
    for(let i=1;i<road.rows.length;i++)for(const fraction of [0,.5,1]){
      const a=road.rows[i-1],b=road.rows[i],row=a.map((value,j)=>value+(b[j]-value)*fraction);
      const [x,y,z,nx,nz,,left,right]=row;
      // The source freeway axis follows the outside lane, so asymmetric
      // half-widths must remain distinct. Every outer tire stays 0.35 m inboard.
      for(const center of [-Math.max(0,left-1.2),0,Math.max(0,right-1.2)])for(const wheel of [-.85,.85]){
        const offset=center+wheel;
        if(offset< -left+.3||offset>right-.3)continue;
        const px=x+nx*offset,pz=z+nz*offset,old=reference(px,y,pz,face=>face.id===road.id&&face.row===i-1);
        assert.ok(old,`${road.id} reference probe left the original source triangles`);
        const hit=support(px,old.y,pz);
        assert.ok(hit&&hit.error<=.03,`${road.id} row ${i} t=${fraction} offset=${offset}: ${JSON.stringify({point:[px,old.y,pz],hit})}`);
        maximumRowHeightDifference=Math.max(maximumRowHeightDifference,Math.abs(old.y-y));
        maximumHeightError=Math.max(maximumHeightError,hit.error);samples++;
      }
    }
  }
  assert.ok(samples>50000,'Every original road row participates; no reduced test sample list');
  t.diagnostic(JSON.stringify({samples,maximumHeightError,maximumRowHeightDifference,
    comparison:'Actual declared native reference triangle height versus actual installed triangle height at each probe; unmodified reference rows are independently checked against the sealed source. No row-center-height assumption.',
    scope:'Static native-triangle support; not a driven lap or a private-model collision replay.'}));
});

const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
function overlapPolygon(a,b){
  let output=[a.a,a.b,a.c].map(point=>[point[0],point[2]]);
  const boundary=[b.a,b.b,b.c].map(point=>[point[0],point[2]]),sign=Math.sign(cross(boundary[0],boundary[1],boundary[2]));
  for(let i=0;i<3&&output.length;i++){
    const input=output;output=[];const a=boundary[i],b=boundary[(i+1)%3];
    for(let j=0;j<input.length;j++){
      const p=input[j],q=input[(j+1)%input.length],dp=sign*cross(a,b,p),dq=sign*cross(a,b,q);
      if(dp>=0)output.push(p);
      if((dp>=0)!==(dq>=0)){const t=dp/(dp-dq);output.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]);}
    }
  }
  return output;
}
function faceHeight(face,[x,z]){
  const {a,b,c,dx,dz,ex,ez,det}=face,u=((x-a[0])*ez-(z-a[2])*ex)/det,v=((z-a[2])*dx-(x-a[0])*dz)/det;
  return a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);
}
const originalIntervals=new Map();
function sourceRowsForObject(objectId){
  if(originalIntervals.has(objectId))return originalIntervals.get(objectId);
  const object=layout.objects.find(object=>object.id===objectId),road=physicalRoads.get(southBayNavigationSection(objectId)?.roadId);
  const indices=[];let previous=-1;
  for(let i=0;i<object.terrain.points.length;i+=2){
    const p=object.terrain.points[i].map((value,k)=>object.position[k]+value*object.size[k]);
    let best=Infinity,index=-1;
    for(let j=previous+1;j<road.rows.length;j++){
      const [x,y,z,nx,nz,,left]=road.rows[j],distance=Math.hypot(x-nx*left-p[0],y-p[1],z-nz*left-p[2]);
      if(distance<best){best=distance;index=j;}
    }
    assert.ok(index>=0&&best<.0001,`${objectId} row ${i/2} must be an actual retained source cross-section: ${best} m`);
    indices.push(index);previous=index;
  }
  originalIntervals.set(objectId,indices);return indices;
}
test('every fitted pavement face stays within one centimetre of its explicit native reference over the complete shared footprint',t=>{
  const original=acceptedPavement();let polygons=0,vertices=0,maximumPlaneError=0;
  for(const face of nativePavement().triangles){
    const owner=southBayNavigationSection(face.id)?.roadId;if(!roads.has(owner))continue;
    const retained=sourceRowsForObject(face.id),start=retained[face.row],end=retained[face.row+1];
    for(const old of original.query(face.bounds)){
      if(old.id!==owner||old.row<start||old.row>=end)continue;
      // An unchanged single source span retains its exact two faces. At a
      // folded boundary cap those faces can overlap each other in plan; that
      // pre-existing self-overlap is not an error introduced by fitting.
      if(end===start+1&&old.side!==face.side)continue;
      const polygon=overlapPolygon(face,old);if(polygon.length<3)continue;
      for(const point of polygon){
        const error=Math.abs(faceHeight(face,point)-faceHeight(old,point));
        assert.ok(error<=.01+1e-7,`${face.id} differs ${error} m from ${owner} at ${point}`);
        maximumPlaneError=Math.max(maximumPlaneError,error);vertices++;
      }
      polygons++;
    }
  }
  assert.ok(polygons>10000&&vertices>30000,'The comparison must visit the full original pavement tessellation');
  t.diagnostic(JSON.stringify({polygons,vertices,maximumPlaneError,
    scope:'Exact polygon-vertex extrema of affine height differences on shared footprints. Native widened footprints require the separate native crossing-clearance review.'}));
});

function edgePosition(edge,atEnd=false){
  const points=edge.points,index=atEnd?points.length-2:0,a=points[index],b=points[index+1];
  const p={x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,z:(a[2]+b[2])/2},dx=b[0]-a[0],dz=b[2]-a[2];
  let result=null,score=Infinity;
  for(const [index,lane] of nativeGraph().lanes.entries()){
    if(lane.mode!=='road'||southBayNavigationSection(lane.road)?.roadId!==edge.roadId)continue;
    const lx=lane.end.x-lane.start.x,lz=lane.end.z-lane.start.z;
    const alignment=(dx*lx+dz*lz)/(Math.hypot(dx,dz)*Math.hypot(lx,lz));
    if(alignment<.5)continue;
    const position=projectLane(lane,index,p),cost=position.distance+(1-alignment)*5;
    if(cost<score){score=cost;result=position;}
  }
  assert.ok(result&&result.distance<7,`${edge.id} lacks a native lane on its own deck and travel direction`);
  return result;
}

function reachable(map,start,end){
  if(start.lane===end.lane&&start.t<=end.t)return true;
  const seen=new Set(),queue=[...map.lanes[start.lane].next];
  for(let i=0;i<queue.length;i++){
    const id=queue[i];if(id===end.lane)return true;if(seen.has(id))continue;
    seen.add(id);queue.push(...map.lanes[id].next.filter(next=>!seen.has(next)));
  }
  return false;
}

test('all 27 accepted highway and destination trips remain reachable in the installed directed lane graph',()=>{
  const map=nativeGraph();
  assert.equal(source.routes.length,27);
  const routes=new Map(nativeSource.routes.map(route=>[route.id,route]));
  for(const original of source.routes){
    const route=routes.get(original.id);
    assert.ok(route,'Missing original itinerary '+original.id);
    const start=edgePosition(edges.get(route.edgeIds[0])),end=edgePosition(edges.get(route.edgeIds.at(-1)),true);
    assert.ok(reachable(map,start,end),route.id);
  }
});

test('mall and college trips keep the forward I-805 entry-to-exit order in both directions',()=>{
  const expectedTrips=[['mall-to-college','ramp-bonita-i805-on-s','ramp-h-i805-off-s'],
    ['college-to-mall','ramp-h-i805-on-n','ramp-bonita-i805-off-n']];
  for(const [id,entry,exit] of expectedTrips){
    const route=nativeSource.routes.find(route=>route.id===id),map=nativeGraph();
    const path=lanePath(map,edgePosition(edges.get(route.edgeIds[0])),edgePosition(edges.get(route.edgeIds.at(-1)),true));
    assert.ok(path?.length,id);
    const sequence=path.map(index=>southBayNavigationSection(map.lanes[index].road)?.roadId).filter((id,i,all)=>id!==all[i-1]);
    const enter=sequence.indexOf(entry),leave=sequence.indexOf(exit);
    assert.ok(enter>=0&&leave>enter,`${id}: ${sequence.join(' → ')}`);
  }
});

test('native cross-road turns follow declared source movements rather than plan-view freeway overlaps',()=>{
  const map=nativeGraph(),allowed=new Set(nativeSource.connections.map(connection=>connection.fromEdge+'\n'+connection.toEdge));
  for(const [a,b] of [['i5-link-north-south','i5-south-1'],['i5-north-5','i5-link-north-north'],
    ['i5-south-5','i5-link-south-south'],['i5-link-south-north','i5-north-1']])allowed.add(a+'\n'+b);
  function identity(lane){
    const section=southBayNavigationSection(lane.road),road=section&&roads.get(section.roadId);
    if(section?.roadId.startsWith('i5-link-'))return section.forwardEdge;
    if(!road)return null;
    const p={x:(lane.start.x+lane.end.x)/2,z:(lane.start.z+lane.end.z)/2};let best=Infinity,forward=true;
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dz=b[2]-a[2],length=dx*dx+dz*dz;
      const u=Math.max(0,Math.min(1,((p.x-a[0])*dx+(p.z-a[2])*dz)/length));
      const gap=Math.hypot(p.x-a[0]-u*dx,p.z-a[2]-u*dz);
      if(gap<best){best=gap;forward=dx*(lane.end.x-lane.start.x)+dz*(lane.end.z-lane.start.z)>0;}
    }
    return forward?section.forwardEdge:section.reverseEdge;
  }
  const identities=map.lanes.map(identity);let checked=0;
  for(const [index,lane] of map.lanes.entries())for(const next of lane.next){
    const a=identities[index],b=identities[next];
    if(!a||!b||a===b)continue;
    assert.ok(allowed.has(a+'\n'+b),`Undeclared directed turn ${a} → ${b}`);checked++;
  }
  assert.ok(checked>100,'The native movement check must cover the new network');
});
