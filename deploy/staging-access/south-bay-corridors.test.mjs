import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import test, {after} from 'node:test';
import {setTimeout as pause} from 'node:timers/promises';
import {mapExport} from '../../frontend/src/worldBuilder/document/mapDocument.ts';
import {terrainIndices} from '../../frontend/src/worldBuilder/document/terrainGrid.ts';
import {lakeMap} from '../../frontend/src/worldBuilder/generation/lakeAster.ts';
import {nativeSouthBaySource} from '../../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildDrivingMap} from '../../frontend/src/navigation/lanes/drivingLanes.ts';
import {lanePath, projectLane, routePoints} from '../../frontend/src/navigation/lanes/laneRoute.ts';
import {driveLane, pilotCourse} from '../../frontend/src/navigation/lanes/lanePilot.ts';
import {southBayNavigationSection} from '../../frontend/src/navigation/lanes/southBayNavigation.ts';
import {localBounds} from '../../frontend/src/worldBuilder/roads/layoutSnapping.ts';
import {binary, observedVehicle, spawnGroundedPair, withDrivers} from './driver-fixture.mjs';

const installedUrl=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
const bytes=await readFile(installedUrl),installed=JSON.parse(bytes),layout=installed.authored_layout;
const mapHash=createHash('sha256').update(bytes).digest('hex');
const source=nativeSouthBaySource();
const roads=new Map(source.roads.map(road=>[road.id,road]));
const owner=id=>southBayNavigationSection(id)?.roadId??id;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const xyz=p=>({x:p[0],y:p[1],z:p[2]});
let graph;
const drivingMap=()=>graph??=buildDrivingMap(layout.objects);
const report={installedMapSha256:mapHash,sourceStudySha256:source.source.sha256,
  fixture:'Bounded unmodified installed road, terrain, structures and nearby collision; only starting pads are relocated.',
  engine:'Actual public-integration-server and BRZ physics. The explicitly supplied mall descriptor is synthetic; this test does not validate the private mall interior.',
  measurement:'Native grounded-wheel snapshots on both clients, with an independent query of the exact exported pavement triangles. Road coverage includes coincident pavement within the 3 cm join tolerance. These are geometric footprint measurements, not solver contact IDs.',
  staticLimits:{sourceWheelSupportMetres:.03,sourceFaceFitMetres:.01},
  dynamicLimits:{tyreBottomToPavementMetres:.09,chassisClearanceMetres:[.55,1.5]},
  nativeExecuted:false,cases:[]};
after(async()=>{
  report.passed=report.nativeExecuted&&report.cases.length===cases.length&&report.cases.every(row=>row.passed);
  if(process.env.SOUTH_BAY_DRIVE_REPORT)await writeFile(process.env.SOUTH_BAY_DRIVE_REPORT,JSON.stringify(report,null,2)+'\n');
});

function worldPoints(object){
  const yaw=object.yaw*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
  return object.terrain.points.map(p=>{const [x,y,z]=p.map((v,i)=>v*object.size[i]);
    return [object.position[0]+c*x+s*z,object.position[1]+y,object.position[2]-s*x+c*z];});
}
function pointOn(points,metres){
  const spans=points.slice(1).map((b,i)=>({a:points[i],b,length:Math.hypot(b[0]-points[i][0],b[2]-points[i][2])}));
  const length=spans.reduce((n,s)=>n+s.length,0);let left=metres<0?length+metres:metres;
  assert.ok(left>=0&&left<length,`The test station ${metres} must be inside its actual road (${length} m)`);
  for(const {a,b,length} of spans){
    if(left>length){left-=length;continue;}
    const t=left/length;return {point:xyz(a.map((v,i)=>v+(b[i]-v)*t)),dx:b[0]-a[0],dz:b[2]-a[2]};
  }
  assert.fail('Missing source road station');
}
function offsetPose(road,points,metres,right){
  const {point,dx,dz}=pointOn(points,metres),offset=right/Math.hypot(dx,dz);
  return {road,point:{x:point.x-dz*offset,y:point.y,z:point.z+dx*offset},dx,dz};
}
function sourcePose(id,metres,lane){
  const road=roads.get(id);
  if(lane===undefined)return {...pointOn(road.points,metres),road:id};
  // Aim at the intended travel lane, counted from the driver's left. The
  // actual trip still has to resolve through the installed directed graph.
  assert.ok(road.oneWay&&lane>=0&&lane<road.lanes.forward);
  return offsetPose(id,road.points,metres,(lane-(road.lanes.forward-1)/2)*3.65);
}
function terrainAxis(id){
  const object=layout.objects.find(object=>object.id===id);assert.ok(object?.terrain);
  const points=worldPoints(object),centers=[];
  for(let i=0;i<points.length;i+=2)centers.push(points[i].map((v,k)=>(v+points[i+1][k])/2));
  return centers;
}
function legacyPose(reverse,metres){
  const centers=terrainAxis('bi-i5-3-0');
  return {...pointOn(reverse?centers.reverse():centers,metres),road:'bi-i5-3-0'};
}
function approachPose(north,towardsI5){
  const id=north?'bin-downtown-feeder-1':'bin-ib-palm-0',centers=terrainAxis(id);
  const oldI5=terrainAxis(north?'bi-i5-3-0':'bi-i5-1-0'),socket=north?oldI5[0]:oldI5.at(-1);
  const gap=p=>Math.hypot(p[0]-socket[0],p[2]-socket[2]);
  const incoming=gap(centers[0])<gap(centers.at(-1))?centers.reverse():centers;
  const length=incoming.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-incoming[i][0],p[2]-incoming[i][2]),0);
  const travel=Math.min(35,length-5);assert.ok(travel>8);
  return {...pointOn(towardsI5?incoming:[...incoming].reverse(),towardsI5?-travel:travel),road:id};
}
function locate(pose){
  const candidates=[];
  for(const [index,lane] of drivingMap().lanes.entries()){
    if(lane.mode!=='road'||owner(lane.road)!==pose.road)continue;
    const dx=lane.end.x-lane.start.x,dz=lane.end.z-lane.start.z;
    const alignment=(dx*pose.dx+dz*pose.dz)/(Math.hypot(dx,dz)*Math.hypot(pose.dx,pose.dz));
    if(alignment<.6)continue;
    const candidate=projectLane(lane,index,pose.point),score=candidate.distance+(1-alignment)*5;
    if(candidate.distance<8)candidates.push({position:candidate,score});
  }
  assert.ok(candidates.length,`No native ${pose.road} lane on the requested deck and direction`);
  return candidates.sort((a,b)=>a.score-b.score);
}
function course(a,b,expected,minLength=140,maxLength=450){
  const map=drivingMap(),starts=locate(a),ends=locate(b),options=starts.flatMap(start=>ends.map(end=>({start,end,score:start.score+end.score})))
    .sort((a,b)=>a.score-b.score);
  let start,end,path;
  // Keep the cars on matching travel lanes. A nearest-centerline choice can
  // select the inner lane at one end and the outer lane at the other, which
  // legitimately requires a lane change beyond this short fixture.
  for(const option of options){
    const candidate=lanePath(map,option.start.position,option.end.position,(from,to)=>{
      const i=expected.indexOf(owner(from.road)),j=expected.indexOf(owner(to.road));
      return i>=0&&j>=i&&j<=i+1;
    });
    if(candidate?.length){start=option.start.position;end=option.end.position;path=candidate;break;}
  }
  assert.ok(path?.length,`No direct native path ${a.road} → ${b.road}`);
  const sequence=path.map(i=>owner(map.lanes[i].road)).filter((id,i,all)=>id!==all[i-1]);
  assert.deepEqual(sequence,expected,'The fixture must cross the intended native seam directly');
  const points=routePoints(map,path,start.point,end.point),result=pilotCourse({points});
  assert.ok(result.length>=minLength&&result.length<maxLength,`Bounded test course ${result.length} m`);
  return {points,...result,owners:sequence};
}
// Independent landmarks in the installed practice-world frame. The rail witness
// is the intersection of J Street with the Blue Line reservation's centreline.
const jUnderpass={name:'J under I-5 north',x:547,z:1430,radius:13,road:'j-street',height:.83};
const jRail={name:'J crossing the rail reserve at grade',x:611,z:1392,radius:8,road:'j-street',height:2};
const i5OverJ={name:'I-5 north over J',x:547,z:1430,radius:13,road:'i5-north-2',height:6.7};

function checkWitness(checkpoint,surface){
  assert.ok(surface?.coincidentOwners.includes(checkpoint.road),
    `Expected ${checkpoint.road} pavement at ${checkpoint.name}`);
  assert.ok(Math.abs(surface.y-checkpoint.height)<.30,
    `Unexpected pavement level at ${checkpoint.name}: ${surface.y} m`);
}

// Five crossings in the same interchange. Pin both decks independently of
// the GPS route so a vehicle switching levels cannot satisfy a checkpoint.
const westOverI5={name:'Westbound return over I-5',x:299,z:811,radius:4,road:'ramp-i5-sr54-4',height:22.6};
const southBelowWest={name:'I-5 under westbound return',x:299,z:811,radius:4,road:'i5-south-2',height:7.20};
const westOverExit={name:'Westbound return over eastbound exit',x:254,z:824,radius:4,road:'ramp-i5-sr54-4',height:22.6};
const exitBelowWest={name:'Eastbound exit under westbound return',x:254,z:824,radius:3,road:'ramp-i5-sr54-2',height:11.10};
const southBelowEast={name:'I-5 under SR-54 east',x:323,z:950,radius:4,road:'i5-south-braid',height:7.20};
const eastOverI5={name:'SR-54 east over I-5',x:323,z:950,radius:4,road:'sr54-east-1',height:15.23};
// Exit 8B goes under the eastbound flyover before climbing over the return.
const eBelowEast={name:'E Street exit under SR-54 east',x:305.65,z:939.43,radius:3,road:'ramp-i5-e-street',height:7.20};
const eastOverE={name:'SR-54 east over E Street exit',x:305.65,z:939.43,radius:3,road:'sr54-east-1',height:15.23};
// Intersect the driven lane guides, which sit off the deck centerlines.
const exit8B={x:324.99,z:1094.66,radius:4};
const eOverWest={...exit8B,name:'E Street exit over westbound return',road:'ramp-i5-e-street',height:14.05};
const westBelowE={...exit8B,name:'Westbound return under E Street exit',road:'ramp-sr54-i5-landing',height:7.20};

function northHill(){
  const road='ramp-i5-sr54-3',points=roads.get(road).points;
  const crest=points.reduce((a,b)=>a[1]>b[1]?a:b),landing=pointOn(points,-10).point;
  assert.ok(crest[1]>points[0][1]+.5&&crest[1]<westOverI5.height&&crest[1]>landing.y+8,
    'The northbound branch climbs a separate hill before descending to I-5');
  return [
    {name:'Northbound hill crest',...xyz(crest),height:crest[1],radius:4,road},
    {name:'Northbound hill descent',...landing,height:landing.y,radius:3,road},
  ];
}

const cases=[
  {id:'north-i5',label:'Downtown I-5 connection',make:()=>[
    course(legacyPose(true,-70),sourcePose('i5-south-1',150),['bi-i5-3-0','i5-link-north-south','i5-south-1']),
    course(sourcePose('i5-north-5',-150),legacyPose(false,70),['i5-north-5','i5-link-north-north','bi-i5-3-0']),
  ]},
  {id:'i805-middle',label:'I-805 between Bonita Road and H Street',make:()=>[
    course(sourcePose('i805-south-8',-65),sourcePose('i805-south-10',65),['i805-south-8','i805-south-9','i805-south-10']),
    course(sourcePose('i805-north-2',-65),sourcePose('i805-north-4',65),['i805-north-2','i805-north-3','i805-north-4']),
  ]},
  {id:'downtown-turns',label:'the repaired Downtown street/I-5 contact',make:()=>[
    course(approachPose(true,true),sourcePose('i5-south-1',65),['bin-downtown-feeder-1','i5-link-north-south','i5-south-1']),
    course(sourcePose('i5-north-5',-65),approachPose(true,false),['i5-north-5','i5-link-north-north','bin-downtown-feeder-1']),
  ]},
  {id:'palm-turns',label:'the repaired Palm Avenue/I-5 contact',make:()=>[
    course(sourcePose('i5-south-5',-65),approachPose(false,false),['i5-south-5','i5-link-south-south','bin-ib-palm-0']),
    course(approachPose(false,true),sourcePose('i5-north-1',65),['bin-ib-palm-0','i5-link-south-north','i5-north-1']),
  ]},
  {id:'h-street-underpass',checkDeck:true,label:'H Street above northbound I-5',make:()=>[
    course(sourcePose('street-1',3),sourcePose('street-2',-3),['street-1','street-2'],110),
    course(sourcePose('i5-north-2',145),sourcePose('i5-north-2',300),['i5-north-2']),
  ]},
  {id:'exit-9-east',checkDeck:true,label:'the I-5 northbound exit to SR-54 east',make:()=>[
    course(sourcePose('i5-north-2',-45),sourcePose('ramp-i5-sr54-1',210),['i5-north-2','ramp-i5-sr54-1']),
    course(sourcePose('ramp-i5-sr54-1',-45,0),sourcePose('sr54-east-3',55,2),
      ['ramp-i5-sr54-1','ramp-i5-sr54-1-after-e-merge','sr54-east-2','sr54-east-3']),
  ]},
  {id:'e-street-fork',checkDeck:true,label:'both branches of the E Street northbound entrance',make:()=>[
    course(sourcePose('e-street-north-approach',8),sourcePose('i5-north-4-after-e-merge',30),
      ['e-street-north-approach','e-street-to-i5-north','i5-north-4-after-e-merge']),
    course(sourcePose('e-street-north-approach',-12),sourcePose('ramp-i5-sr54-1-after-e-merge',30),
      ['e-street-north-approach','e-street-to-sr54-east','ramp-i5-sr54-1-after-e-merge']),
  ]},
  {id:'j-street-underpass',checkDeck:true,label:'J Street beneath northbound I-5 and across the Blue Line reserve',
    witnesses:[[jUnderpass,jRail],[i5OverJ]],make:()=>[
      course(sourcePose('j-street',25),sourcePose('j-street',-1),['j-street']),
      course(sourcePose('i5-north-2',40),sourcePose('i5-north-2',200),['i5-north-2']),
    ]},
  {id:'sweetwater-flyovers',checkDeck:true,label:'the separate Sweetwater return and eastbound exit',
    witnesses:[[westOverI5,westOverExit,westBelowE],[exitBelowWest,eastOverE,eastOverI5]],make:()=>[
      course(sourcePose('sr54-west-8',-28,1),sourcePose('i5-south-3',21,5),
        ['sr54-west-8','sr54-west-taper','ramp-i5-sr54-4','ramp-sr54-i5-landing','i5-south-3'],600,700),
      course(sourcePose('i5-south-approach',-40,4),sourcePose('sr54-east-1',95,0),
        ['i5-south-approach','ramp-i5-sr54-2','sr54-east-1'],370,500),
    ]},
  {id:'sweetwater-east-merge',checkDeck:true,label:'Sweetwater two lane pairs onto the south bank of SR-54 east',
    // Fixed lane centres just past the common crest. The radii are smaller
    // than half a lane so the other incoming stream cannot pass this test.
    witnesses:[[{name:'Inside pair from southbound I-5',road:'sr54-east-2',x:465.86,z:927.30,height:19.8,radius:1.50}],
      [{name:'Outside pair from northbound I-5',road:'sr54-east-2',x:468.55,z:934.09,height:19.8,radius:1.50}]],make:()=>[
      course(sourcePose('sr54-east-1',-108,0),sourcePose('sr54-east-3',50,0),
        ['sr54-east-1','sr54-east-2','sr54-east-3'],215,420),
      course(sourcePose('ramp-i5-sr54-1',-55,0),sourcePose('sr54-east-3',50,2),
        ['ramp-i5-sr54-1','ramp-i5-sr54-1-after-e-merge','sr54-east-2','sr54-east-3'],215,420),
    ]},
  {id:'sweetwater-through-hill',checkDeck:true,label:'the Sweetwater I-5 through lanes and northbound hill',
    witnesses:[[southBelowWest,southBelowEast],northHill()],make:()=>[
      course(sourcePose('i5-south-approach',-40,0),sourcePose('i5-south-3',25,0),
        ['i5-south-approach','i5-south-2','i5-south-e-approach','i5-south-braid','i5-south-3'],450,630),
      course(sourcePose('sr54-west-6',-35,3),sourcePose('i5-north-5-merge',35,5),
        ['sr54-west-6','ramp-i5-sr54-3','i5-north-5-merge']),
    ]},
  {id:'sweetwater-e-street',checkDeck:true,label:'Sweetwater Exit 8B over the SR-54 west return to I-5 south',
    pairedCrossing:[eOverWest,westBelowE],witnesses:[[eBelowEast,eOverWest],[westBelowE]],make:()=>[
      course(sourcePose('i5-south-e-approach',-35,4),sourcePose('ramp-e-street-signal',-20,0),
        ['i5-south-e-approach','ramp-i5-e-street','ramp-e-street-signal'],300,430),
      course(sourcePose('ramp-i5-sr54-4',-84,1),sourcePose('i5-south-3',21,5),
        ['ramp-i5-sr54-4','ramp-sr54-i5-landing','i5-south-3'],265,325),
    ]},
  {id:'sweetwater-west-fork',checkDeck:true,label:'Sweetwater west split to the E Street signal and I-5 south',
    witnesses:[[{name:'E Street branch above the bike trail',road:'ramp-sr54-e-street',x:292.1,z:1128.9,height:14.97,radius:3.5}],
      [{name:'I-5 south beyond both tapers',road:'i5-south-4',x:430,z:1280,height:2.15,radius:5}]],make:()=>[
      course(sourcePose('ramp-i5-sr54-4',-35,1),sourcePose('ramp-e-street-signal',-14,1),
        ['ramp-i5-sr54-4','ramp-sr54-e-street','ramp-e-street-signal'],280,350),
      course(sourcePose('ramp-sr54-i5-landing',55,1),sourcePose('i5-south-4',53,3),
        ['ramp-sr54-i5-landing','i5-south-3','i5-south-taper','i5-south-4'],255,350),
    ]},
  {id:'otay-905-fork',checkDeck:true,label:'both Otay exits to SR-905',
    witnesses:[[{name:'Eastbound flyover above SR-905',x:1509,z:2043,height:42.94,radius:4,road:'otay-905-east'}],
      [{name:'Westbound branch above I-805',x:1449.8,z:1930,height:26.91,radius:3,road:'otay-905-west'}]],
    make:()=>{
      // Stagger the starting pads on the shared approach to the fork.
      const pose=(road,x,y,z,dx,dz)=>({road,point:{x,y,z},dx,dz});
      return [
        course(pose('otay-905-east',1500,26.8,1742,-.5,1),pose('bi-sr905-2',1853,42.25,2073.5,1,.06),
          ['otay-905-east','bi-sr905-2'],600,720),
        course(pose('otay-905-east',1541,24.1,1674,-.75,1),pose('bi-sr905-0',1290,14.5,2037.45,-1,-.01),
          ['otay-905-east','otay-905-west','bi-sr905-0'],420,575),
      ];
    }},
  {id:'i5-sr905-landing',checkDeck:true,label:'the shared I-5 and SR-905 landing',make:()=>{
    const freeway='bi-i5-0-1',ramp='bi-i5-905-ramp-0',west='bi-sr905-west-0',east='bi-sr905-0';
    const pose=(id,metres,right=0)=>offsetPose(id,terrainAxis(id),metres,right);
    return [course(pose(freeway,-118,10),pose(ramp,-10),[freeway,ramp]),
      course(pose(west,-75,5),pose(east,120,5),[west,east])];
  }},
];
const fixtures=new Map();
function objectBounds(object){
  const b=localBounds(object),yaw=object.yaw*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
  const extents=[[b.min[0],b.min[2],b.max[0],b.max[2]],...object.parts.map(p=>[
    (p.position[0]-p.size[0]/2)*object.size[0],(p.position[2]-p.size[2]/2)*object.size[2],
    (p.position[0]+p.size[0]/2)*object.size[0],(p.position[2]+p.size[2]/2)*object.size[2]])];
  const corners=extents.flatMap(([x0,z0,x1,z1])=>[[x0,z0],[x0,z1],[x1,z0],[x1,z1]])
    .map(([x,z])=>[object.position[0]+c*x+s*z,object.position[2]-s*x+c*z]);
  return [Math.min(...corners.map(p=>p[0])),Math.min(...corners.map(p=>p[1])),Math.max(...corners.map(p=>p[0])),Math.max(...corners.map(p=>p[1]))];
}
function fixture(spec){
  if(fixtures.has(spec.id))return fixtures.get(spec.id);
  assert.ok(spec.id.length>=1&&spec.id.length<=40&&!/[\x00-\x1F\x7F]/.test(spec.id),'Invalid fixture world name '+spec.id);
  const courses=spec.make(),points=courses.flatMap(c=>c.points),margin=35;
  const bounds=[Math.min(...points.map(p=>p.x))-margin,Math.min(...points.map(p=>p.z))-margin,
    Math.max(...points.map(p=>p.x))+margin,Math.max(...points.map(p=>p.z))+margin];
  const nearby=layout.objects.filter(object=>{
    const b=objectBounds(object);return b[0]<=bounds[2]&&b[2]>=bounds[0]&&b[1]<=bounds[3]&&b[3]>=bounds[1];
  });
  // The far edge of an Otay terrain tile lies outside the 5 km district
  // cell. Keep every installed coordinate and use the regional map identity.
  const map=spec.id.includes('905')?'binational_practice':'coastal_district';
  const bounded={...layout,map_id:map,title:spec.label,objects:nearby,groups:[],
    spawns:layout.spawns.slice(0,2).map((pad,i)=>{
      const a=courses[i].sample(0),b=courses[i].sample(2);
      return {...pad,position:[a.x,a.y,a.z],yaw:Math.atan2(b.x-a.x,b.z-a.z)*180/Math.PI};
    })};
  const document=JSON.parse(mapExport(lakeMap(bounded,'Actual installed South Bay road seam; public test server, synthetic mall descriptor')));
  const documentBytes=Buffer.byteLength(JSON.stringify(document));
  assert.ok(documentBytes<1024*1024-2048,'A native installed map is replayed through a bounded live-editor fixture');
  assert.ok(nearby.length>courses.flatMap(c=>c.owners).length,'All nearby original terrain and structures must remain in the fixture');
  const result={map,document,documentBytes,objects:nearby,courses,bounds};fixtures.set(spec.id,result);return result;
}

test('native South Bay drive fixtures retain the installed collision and legal travel directions',t=>{
  for(const spec of cases){
    const f=fixture(spec);
    if(spec.witnesses){
      const surface=pavement(f.objects);
      for(const [i,checkpoints] of spec.witnesses.entries()){
        let previous=-Infinity;
        for(const checkpoint of checkpoints){
          const {x,z,height,radius}=checkpoint;
          const projected=nearestCourseProjection(f.courses[i],[x,height,z]);
          assert.ok(projected.distance<radius && projected.station>previous &&
            projected.station>3 && projected.station<f.courses[i].length-3,
            `Course misses or reverses the intended crossing at ${checkpoint.name}`);
          checkWitness(checkpoint,surface(projected.point.x,projected.point.y,projected.point.z));
          previous=projected.station;
        }
      }
    }
    t.diagnostic(JSON.stringify({id:spec.id,installedMapSha256:mapHash,objects:f.objects.length,documentBytes:f.documentBytes,
      directions:f.courses.map(c=>({length:c.length,roadSequence:c.owners,start:c.sample(0),end:c.sample(c.length)}))}));
  }
});

function pavement(objects){
  const grid=new Map(),cell=32;
  for(const object of objects){
    if(!object.solid||object.terrain?.surface!=='firm')continue;
    const points=worldPoints(object),indices=terrainIndices(object.terrain);
    for(let i=0;i<indices.length;i+=3){
      const [a,b,c]=indices.slice(i,i+3).map(j=>points[j]);
      const dx=b[0]-a[0],dz=b[2]-a[2],ex=c[0]-a[0],ez=c[2]-a[2],det=dx*ez-dz*ex;
      if(Math.abs(det)<1e-10)continue;
      const face={a,b,c,dx,dz,ex,ez,det,id:object.id,owner:owner(object.id)};
      for(let x=Math.floor(Math.min(a[0],b[0],c[0])/cell);x<=Math.floor(Math.max(a[0],b[0],c[0])/cell);x++)
        for(let z=Math.floor(Math.min(a[2],b[2],c[2])/cell);z<=Math.floor(Math.max(a[2],b[2],c[2])/cell);z++){
          const key=x+','+z;if(!grid.has(key))grid.set(key,[]);grid.get(key).push(face);
        }
    }
  }
  return (x,y,z)=>{
    let best=null;const hits=[];
    for(const f of grid.get(Math.floor(x/cell)+','+Math.floor(z/cell))??[]){
      const {a,b,c,dx,dz,ex,ez,det}=f,u=((x-a[0])*ez-(z-a[2])*ex)/det,v=((z-a[2])*dx-(x-a[0])*dz)/det;
      const epsilon=.0001*Math.max(Math.hypot(dx,dz),Math.hypot(ex,ez),Math.hypot(ex-dx,ez-dz))/Math.abs(det);
      if(u< -epsilon||v< -epsilon||u+v>1+epsilon)continue;
      const height=a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]),error=Math.abs(height-y);
      const hit={y:height,error,id:f.id,owner:f.owner};hits.push(hit);
      if(!best||error<best.error)best=hit;
    }
    return best&&{...best,coincidentOwners:[...new Set(hits.filter(hit=>Math.abs(hit.y-best.y)<=.03).map(hit=>hit.owner))]};
  };
}
const yawOf=car=>{const [x,y,z,w]=car.rotation;return Math.atan2(2*(x*z+y*w),1-2*(x*x+y*y));};

// Compare against the closest deck in 3D without advancing the pilot.
// A horizontal-only projection jumps to the other leg of a stacked loop.
function nearestCourseProjection(course,position){
  let best=null;
  for(const [index,span] of course.spans.entries()){
    const dx=span.b.x-span.a.x,dz=span.b.z-span.a.z,squared=dx*dx+dz*dz;
    if(!squared)continue;
    const t=clamp(((position[0]-span.a.x)*dx+(position[2]-span.a.z)*dz)/squared,0,1);
    const point={x:span.a.x+t*dx,y:span.a.y+t*(span.b.y-span.a.y),z:span.a.z+t*dz};
    const distance=Math.hypot(position[0]-point.x,position[2]-point.z);
    const spatialDistance=Math.hypot(distance,position[1]-point.y);
    if(!best||spatialDistance<best.spatialDistance)
      best={span:index,station:span.start+t*span.length,point,distance,spatialDistance,heading:Math.atan2(dx,dz)};
  }
  return best;
}

// Repeat the public leave/join/spawn flow after both cars stop. Check both
// observers against the actual assigned deck, including the H Street stack.
async function verifyReentry(drivers, worldId, f, surface) {
  for (const driver of drivers) await driver.ok('mode_leave');
  await spawnGroundedPair(drivers,worldId,f.map);
  const placements=[];
  for (const observer of drivers) {
    const assigned=[];
    for (const driver of drivers) {
      const car=observedVehicle(observer,driver), [x,y,z]=car.position;
      assert.equal(car.room_id,worldId);
      const candidates=f.courses.map((course,index)=>{
        const start=course.sample(0);
        return {index,start,gap:Math.hypot(x-start.x,z-start.z)};
      }).sort((a,b)=>a.gap-b.gap);
      const closest=candidates[0], road=surface(x,y-.9,z);
      assert.ok(closest.gap<3 && road, 'The recovered BRZ must occupy a fixture start pad');
      assert.ok(Math.abs(road.y-closest.start.y)<.75, 'The recovered BRZ is on the wrong road deck');
      assert.ok(road.coincidentOwners.includes(f.courses[closest.index].owners[0]), 'Recovered onto unexpected road');
      assigned.push(closest.index);
    }
    assert.equal(new Set(assigned).size,2,'Both start pads must accept a grounded BRZ');
    placements.push(assigned);
  }
  assert.deepEqual(placements[0],placements[1]);
  return placements[0];
}

for(const spec of cases)test(`two BRZs drive the verified routes through ${spec.label}`,{
  skip:!binary&&'Native binary unavailable locally; the existing placement workflow builds and runs the public fixture server.',timeout:120000,
},async t=>{
  const f=fixture(spec),surface=pavement(f.objects),result={id:spec.id,executed:true,passed:false,
    objects:f.objects.length,documentBytes:f.documentBytes,roadSequences:f.courses.map(c=>c.owners),courseLengths:f.courses.map(c=>c.length)};
  report.nativeExecuted=true;report.cases.push(result);
  if(spec.pairedCrossing){
    const [{x,z}]=spec.pairedCrossing;
    const [upper,lower]=spec.pairedCrossing.map(checkpoint=>{
      const hit=surface(x,checkpoint.height,z);
      checkWitness(checkpoint,hit);
      return hit.y;
    });
    result.crossing={x,z,upper,lower,pavementGapMetres:upper-lower,closestSnapshots:[]};
  }
  try{
    await withDrivers(async connect=>{
      const number=cases.indexOf(spec)+1;
      const drivers=[await connect('SouthBay'+number+'A','male'),await connect('SouthBay'+number+'B','female')];
      const ownerDriver=drivers[0],{world_id}=await ownerDriver.ok('world_create',{map:f.map,name:spec.id,listed:true});
      await ownerDriver.ok('mode_join',{mode:'editor',map:f.map,hero:'brz'});
      await ownerDriver.ok('editor_apply',{world_id,document:f.document});
      await ownerDriver.ok('mode_leave');
      await spawnGroundedPair(drivers,world_id,f.map);
      const assignment=drivers.map(driver=>{
        const [x,,z]=driver.vehicle().position;
        return f.courses.reduce((best,c,i)=>Math.hypot(x-c.sample(0).x,z-c.sample(0).z)<Math.hypot(x-f.courses[best].sample(0).x,z-f.courses[best].sample(0).z)?i:best,0);
      });
      assert.notEqual(...assignment,'The two drivers must start on their respective route legs');
      const models=drivers.map(d=>d.vehicle().vehicle_id),progress=[0,0],peaks=[0,0],ticks=drivers.map(()=>new Set());
      const witnessed=drivers.map(()=>drivers.map(()=>new Set()));
      const observed=drivers.map(()=>drivers.map(()=>new Set())),started=drivers.map(d=>[...d.vehicle().position]);
      const lastSentInputs=drivers.map(()=>null);
      result.driverCourses=drivers.map((driver,i)=>({driver:i,playerId:driver.self(),courseIndex:assignment[i],
        owners:f.courses[assignment[i]].owners,length:f.courses[assignment[i]].length}));
      let activeObservation;
      let minClearance=Infinity,maxClearance=-Infinity,maxWheelError=0,maxGuideDeviation=0,maxDeckError=0,seq=0;
      // The full approaches reach 720 m. Budget 145 ms/m at the existing
      // 10 m/s cap, retaining the original floor for shorter drives.
      const deadline=Date.now()+Math.max(80000,...f.courses.map(c=>145*c.length));
      try{
        while(Date.now()<deadline){
          const controls=drivers.map((driver,i)=>{
            const car=driver.vehicle(),c=f.courses[assignment[i]],control=driveLane(c,{x:car.position[0],z:car.position[2],yaw:yawOf(car),speed:car.speed},progress[i]);
            progress[i]=control.metres;return control;
          });
          for(const [j,observer] of drivers.entries()){
            const snapshot=observer.latest.get('snapshot');ticks[j].add(snapshot.data.tick);
            const pair=spec.pairedCrossing?[]:null;
            for(const [i,driver] of drivers.entries()){
              const course=f.courses[assignment[i]];
              activeObservation={observer:j,observerPlayerId:observer.self(),driver:i,driverPlayerId:driver.self(),
                observerTick:snapshot.data.tick,driverTick:driver.latest.get('snapshot')?.data?.tick,
                courseIndex:assignment[i],station:progress[i],guide:course.sample(progress[i]),
                nextPilotControl:controls[i],lastSentInput:lastSentInputs[i]};
              const car=observedVehicle(observer,driver),[x,y,z]=car.position;
              if(pair)pair[assignment[i]]=car.position;
              Object.assign(activeObservation,{
                position:[...car.position],rotation:[...car.rotation],yaw:yawOf(car),speed:car.speed,
                wheels:car.wheels.map(w=>({position:[...w.position],radius:w.radius,grounded:w.grounded}))});
              assert.equal(car.room_id,world_id);assert.equal(car.vehicle_id,models[i]);
              assert.equal(car.wheels.filter(w=>w.grounded).length,4,`Lost tire contact: ${spec.id} ${i} ${car.position}`);
              const road=surface(x,y-.9,z);assert.ok(road,'The BRZ chassis must remain above actual pavement');
              for(const checkpoint of spec.witnesses?.[assignment[i]]??[]){
                // Both decks occupy the same footprint. Count the requested surface only.
                if(Math.hypot(x-checkpoint.x,z-checkpoint.z)>checkpoint.radius || Math.abs(road.y-checkpoint.height)>.75)continue;
                checkWitness(checkpoint,road);
                witnessed[j][i].add(checkpoint.name);
              }
              const clearance=y-road.y;minClearance=Math.min(minClearance,clearance);maxClearance=Math.max(maxClearance,clearance);
              assert.ok(clearance>.55&&clearance<1.5,`Chassis clearance ${clearance} m at ${car.position}`);
              const guide=course.sample(progress[i]),deviation=Math.hypot(x-guide.x,z-guide.z);maxGuideDeviation=Math.max(maxGuideDeviation,deviation);
              assert.ok(deviation<2.25,`BRZ left its production lane guide by ${deviation} m`);
              if(spec.checkDeck){
                const projected=nearestCourseProjection(course,car.position);
                const deckError=Math.abs(road.y-projected.point.y);
                maxDeckError=Math.max(maxDeckError,deckError);
                assert.ok(deckError<.75,'BRZ changed road decks at '+car.position+' ('+deckError+' m)');
              }
              for(const wheel of car.wheels){
                const hit=surface(wheel.position[0],wheel.position[1]-wheel.radius,wheel.position[2]);
                assert.ok(hit&&hit.error<.09,`Dynamic tire/pavement mismatch: ${JSON.stringify({wheel,hit})}`);
                maxWheelError=Math.max(maxWheelError,hit.error);
                // Exact shared-plane repairs have several equally valid
                // geometric owners. Do not infer a solver contact label from
                // micrometre differences between their serialized faces.
                for(const id of hit.coincidentOwners)observed[j][i].add(id);
              }
              peaks[i]=Math.max(peaks[i],car.speed);
            }
            // Capture both chassis in the same server tick, ordered by course.
            // The separate deck checks above do not depend on arrival timing.
            if(pair){
              const {x,z,closestSnapshots}=result.crossing;
              const distance=Math.max(...pair.map(p=>Math.hypot(p[0]-x,p[2]-z)));
              if(!closestSnapshots[j]||distance<closestSnapshots[j].maxDistanceMetres){
                const [upper,lower]=pair;
                closestSnapshots[j]={observer:j,tick:snapshot.data.tick,maxDistanceMetres:distance,
                  upper:[...upper],lower:[...lower],chassisGapMetres:upper[1]-lower[1]};
              }
            }
          }
          const finished=drivers.every((driver,i)=>f.courses[assignment[i]].length-progress[i]<4&&driver.vehicle().speed<.6);
          if(finished){
            if(spec.witnesses){
              for(const [j,row] of witnessed.entries())for(const [i,seen] of row.entries())
                assert.deepEqual([...seen],spec.witnesses[assignment[i]].map(p=>p.name),
                  `Observer ${j} missed or reversed driver ${i}'s crossing sequence`);
              result.observedCrossings=witnessed.map(row=>row.map(seen=>[...seen]));
            }
            for(const [j,row] of observed.entries())for(const [i,owners] of row.entries())
              for(const expected of f.courses[assignment[i]].owners)assert.ok(owners.has(expected),`Observer ${j} missed driver ${i} crossing the supported ${expected} footprint`);
            assert.ok(peaks.every(speed=>speed>5)&&ticks.every(values=>values.size>=60));
            if(spec.checkDeck){
              result.endedBeforeReentry=drivers.map(driver=>[...driver.vehicle().position]);
              result.reentryCourses=await verifyReentry(drivers,world_id,f,surface);
              result.maximumDeckErrorMetres=maxDeckError;
            }
            Object.assign(result,{passed:true,world_id,progressMetres:progress,peakSpeedMetresPerSecond:peaks,
              snapshots:ticks.map(values=>values.size),chassisClearanceMetres:[minClearance,maxClearance],
              maximumDynamicWheelErrorMetres:maxWheelError,maximumGuideDeviationMetres:maxGuideDeviation,
              vehicleModels:models,observedPavementFootprints:observed.map(row=>row.map(values=>[...values].sort())),started,
              ended:result.endedBeforeReentry??drivers.map(d=>d.vehicle().position)});
            t.diagnostic(JSON.stringify(result));return;
          }
          seq++;
          for(const [i,driver] of drivers.entries()){
            const car=driver.vehicle(),control=controls[i],remaining=f.courses[assignment[i]].length-progress[i];
            const target=remaining<4?0:Math.min(10,Math.sqrt(Math.max(0,remaining-2)*5));
            const input={type:'input',seq,dt:1/30,steer:clamp(-control.steering*.68/.6,-1,1),
              // Hold the stopped car on its grade while the longer leg
              // finishes. Speed feedback alone releases the brake at rest.
              throttle:car.speed<target?control.throttle:0,
              brake:target===0?1:Math.max(control.brake,clamp((car.speed-target)*.4,0,1)),
              handbrake:0,vehicleMask:1,playerMask:0};
            driver.send(input);
            lastSentInputs[i]={...input,targetSpeed:target,atSnapshotTick:driver.latest.get('snapshot').data.tick};
          }
          await pause(33);
        }
        assert.fail('Native South Bay driving timed out: '+JSON.stringify({progress,positions:drivers.map(d=>d.vehicle().position)}));
      }catch(error){
        try{
          result.failure={...activeObservation,
            nearestProjection:activeObservation?.position&&nearestCourseProjection(f.courses[activeObservation.courseIndex],activeObservation.position),
            observerFrames:drivers.map((observer,j)=>{
              const frame=observer.latest.get('snapshot');
              return {observer:j,tick:frame?.data?.tick,vehicles:drivers.map((driver,i)=>{
                const car=frame?.data?.entities?.find(entity=>entity.id===driver.self());
                return car?{driver:i,playerId:driver.self(),courseIndex:assignment[i],position:[...car.position],
                  speed:car.speed,yaw:yawOf(car),groundedWheels:car.wheels.filter(w=>w.grounded).length,
                  nearestProjection:nearestCourseProjection(f.courses[assignment[i]],car.position)}:null;
              })};
            })};
        }catch(diagnosticError){
          result.failure={observer:activeObservation?.observer,driver:activeObservation?.driver,diagnosticError:String(diagnosticError)};
        }
        throw error;
      }finally{
        Object.assign(result,{world_id,vehicleModels:models,progressMetres:progress,peakSpeedMetresPerSecond:peaks,
          snapshots:ticks.map(values=>values.size),chassisClearanceMetres:[minClearance,maxClearance],
          maximumDynamicWheelErrorMetres:maxWheelError,maximumGuideDeviationMetres:maxGuideDeviation,
          observedPavementFootprints:observed.map(row=>row.map(values=>[...values].sort())),started,
          ended:result.endedBeforeReentry??drivers.map(d=>d.vehicle()?.position??null)});
        for(const driver of drivers)driver.send({type:'input',seq:++seq,dt:1/30,steer:0,throttle:0,brake:1,handbrake:0,vehicleMask:1,playerMask:0});
      }
    });
  }catch(error){result.error=error.stack;throw error;}
});
