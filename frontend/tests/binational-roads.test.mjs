import { cityRoadPaint } from '../src/worldBuilder/scene/cityRoadPaint.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { binationalRoads } from '../src/worldBuilder/roads/binationalRoads.ts';
import { buildDrivingMap } from '../src/navigation/lanes/drivingLanes.ts';
import { lanePath, locateLane } from '../src/navigation/lanes/laneRoute.ts';
import { parseLayout, emptyLayout, partTransform } from '../src/worldBuilder/document/layoutDocument.ts';
import { region } from '../src/worldBuilder/generation/binationalGeo.ts';
import { makeWorld } from './fixtures/threeCityCollisionWorld.mjs';
import installed from '../../avenlab-server/src/assets/blocks/binational_practice_colliders.json' with {type: 'json'};

const built=binationalRoads(), byId=new Map(built.paths.map(path=>[path.id,path]));
const shape=(p)=>({x:p[0],y:p[1],z:p[2]});
function station(id,index=1){return byId.get(id).points.at(index);}

test('regional road output fits the editable-map limits with contiguous, bounded grades',()=>{
  const layout={...emptyLayout('binational'),objects:built.objects,spawns:built.spawns};
  assert.doesNotThrow(()=>parseLayout(layout));
  assert.ok(built.objects.length<700 && JSON.stringify(layout).length<600_000);
  const count=built.objects.reduce((n,o)=>n+o.parts.length+(o.terrain?2*(o.terrain.columns-1)*(o.terrain.points.length/o.terrain.columns-1):0),0);
  assert.ok(count<7000,count);
  for(const path of built.paths)for(let i=1;i<path.points.length;i++){
    const a=path.points[i-1],b=path.points[i];
    const grade=Math.abs(b[1]-a[1])/Math.hypot(a[0]-b[0],a[2]-b[2]);
    assert.ok(grade<.18,`${path.id} grade ${grade}`);
  }
  for(const [id,lon,lat] of [['i5-1',-117.0872,32.58336],['i5-2',-117.14754,32.71107]]){
    const {x,z}=region.project(lon,lat);assert.deepEqual([station(id,-1)[0],station(id,-1)[2]],[x,z]);
  }
});

test('GPS joins cross-border highway, coast and mountain endpoints while separating upper and lower streets',()=>{
  const graph=buildDrivingMap(built.objects);
  function lane(id,i,reverse=false){const p=station(id,i),q=station(id,i+1),yaw=Math.atan2(q[0]-p[0],q[2]-p[2])+(reverse?Math.PI:0);
    const near=locateLane(graph,shape(p.map((v,i)=>(v+q[i])/2)),yaw);assert.ok(near&&near.distance<7,id);return near;}
  const west=lane('matadero-bridge',2),east=lane('aeropuerto-deck',4);
  const path=lanePath(graph,west,east); assert.ok(path?.length,'viaduct route');
  assert.ok(path.some(i=>graph.lanes[i].road.startsWith('bi-soler-tunnel-')));
  assert.ok(path.every(i=>!graph.lanes[i].road.startsWith('bi-internacional-below-')));
  const mesa=lane('sr905',3),port=lane('1-port',2);
  assert.ok(lanePath(graph,mesa,port)?.length,'Otay Mesa to Ensenada');
  const freeway=lane('i5-2',3,true),three=lane('3-valle',5);
  assert.ok(lanePath(graph,freeway,three)?.length,'San Ysidro to MEX-3');
});

test('installed terrain, roads and props keep Matadero, the El Soler bore and both Avenida levels driveable',async()=>{
  await RAPIER.init();
  const world=makeWorld(installed.authored_layout);
  function hit(x,y,z,dir,limit,filter){return world.castRayAndGetNormal(new RAPIER.Ray({x,y,z},{x:0,y:dir,z:0}),limit,true,
    undefined,undefined,undefined,undefined,filter);}
  try {
    for(const id of ['matadero-bridge','soler-cut','soler-tunnel','internacional-approach','internacional-deck','aeropuerto-deck','internacional-below']){
      const points=byId.get(id).points;
      for(let i=1;i<points.length;i++) {
        const a=points[i-1],b=points[i], length=Math.hypot(b[0]-a[0],b[2]-a[2]);const dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length;
        for(const t of [.08,.5,.92]) for(const lane of [-4,4]) for(const wheel of [-.85,.85]){
          const y=a[1]+(b[1]-a[1])*t,x=a[0]+dx*length*t-dz*(lane+wheel),z=a[2]+dz*length*t+dx*(lane+wheel);
          const road=hit(x,y+.7,z,-1,1.4);assert.ok(road?.normal.y>.85,`${id} segment ${i} ${t}`);
          assert.ok(road.collider.parent().userData.terrain?.traffic,`${id} wrong surface ${road.collider.parent().userData.id}`);
        }
      }
    }
    // Check the actual batched renderer triangles, including the diagonal
    // at each change of grade. No separate paint objects are transmitted.
    const decks=installed.authored_layout.objects.filter(o=>o.terrain?.traffic &&
      /^bi-(matadero-bridge|soler-cut|soler-tunnel|internacional-approach|internacional-deck|aeropuerto-deck|aeropuerto-approach)-/.test(o.id));
    const paint=cityRoadPaint(decks);
    assert.ok(paint.white.length>140*18 && paint.yellow.length>0);
    for(const mesh of [paint.white,paint.yellow])for(let i=0;i<mesh.length;i+=9) {
      for(const j of [0,3,6]){
        const [x,y,z]=[0,1,2].map(k=>.85*mesh[i+j+k]+.05*(mesh[i+k]+mesh[i+3+k]+mesh[i+6+k]));
        const under=hit(x,y+.12,z,-1,.4);
        assert.ok(under?.collider.parent().userData.terrain?.traffic,`paint left pavement at ${x},${y},${z}`);
        const air=under.toi-.12;
        assert.ok(air>.012&&air<.095,`stripe height ${air} above ${under.collider.parent().userData.id} at ${x},${y},${z}`);
      }
    }
    const lights=built.objects.filter(o=>o.piece==='harbor-lamp');assert.equal(lights.length,9);
    for(const light of lights){
      const pole=partTransform(light,light.parts[0]).position;
      const under=hit(pole[0],light.position[1]+.20,pole[2],-1,1,collider=>collider.parent().userData.id!==light.id);
      assert.ok(under?.collider.parent().userData.id.includes('parapet'),`${light.id} pole off edge beam`);
    }
    const [x,y,z]=station('soler-tunnel',4);const roof=hit(x,y+1,z,1,15);assert.equal(roof?.collider.parent().userData.id,'bi-soler-lining');
    assert.ok(roof.toi>4.2);
    assert.equal(hit(x,y+35,z,-1,40)?.collider.parent().userData.id,'bi-soler-hill');
    const [lx,ly,lz]=station('internacional-below',0);const upper=hit(lx,ly+1.7,lz,1,25);
    assert.ok(upper?.collider.parent().userData.id.startsWith('bi-internacional-deck-'));
    assert.ok(upper.toi>5,'Clearance above the lower street');
  } finally {world.free();}
});

test('both installed airport approaches clear runway shoulders, aprons, terminal buildings and skybridge supports',async()=>{
  await RAPIER.init();
  const world=makeWorld(installed.authored_layout);
  try{
    for(const id of ['airport-otay','sr905']){
      const path=byId.get(id),code=id==='sr905'?'sdm':'tij';
      const airfield=collider=>{
        const key=collider.parent().userData.id;
        return key.startsWith(`field-${code}-`)||key.startsWith(`regional-${code}-`)||key===`regional-runway-${code}`;
      };
      // Four-metre-long vehicle volumes sweep the entire carriageway continuously, including
      // the outside shoulders. Starting the box below the asphalt detects apron-lip intrusions.
      const crossSection=new RAPIER.Cuboid(path.width/2-.15,1.45,2.1);
      for(let i=1;i<path.points.length;i++){
        const a=path.points[i-1],b=path.points[i],dx=b[0]-a[0],dz=b[2]-a[2];
        const span=Math.hypot(dx,dz),steps=Math.ceil(span/4),yaw=Math.atan2(dx,dz)/2;
        for(let j=0;j<=steps;j++){
          const t=j/steps, x=a[0]+dx*t, y=a[1]+(b[1]-a[1])*t, z=a[2]+dz*t;
          const blockers=[];
          world.intersectionsWithShape({x,y:y+1.15,z},{x:0,y:Math.sin(yaw),z:0,w:Math.cos(yaw)},crossSection,
            collider=>{blockers.push(collider.parent().userData.id);return true;},undefined,undefined,undefined,undefined,airfield);
          assert.deepEqual(blockers,[],`${id} at ${x},${z}`);
        }
      }
    }
  }finally{world.free();}
});
