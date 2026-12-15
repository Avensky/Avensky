import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {setTimeout as pause} from 'node:timers/promises';
import {mapExport} from '../../frontend/src/worldBuilder/document/mapDocument.ts';
import {lakeMap} from '../../frontend/src/worldBuilder/generation/lakeAster.ts';
import {landSurvey} from '../../frontend/src/worldBuilder/generation/landSurvey.ts';
import {localBounds} from '../../frontend/src/worldBuilder/roads/layoutSnapping.ts';
import {driveLane,pilotCourse} from '../../frontend/src/navigation/lanes/lanePilot.ts';
import {binary,observedVehicle,spawnGroundedPair,withDrivers} from './driver-fixture.mjs';

const installedUrl=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
const layout=JSON.parse(await readFile(installedUrl)).authored_layout;
const map='coastal_district';
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const yawOf=car=>{const [x,y,z,w]=car.rotation;return Math.atan2(2*(x*z+y*w),1-2*(x*x+y*y));};

// Keep all colliders near either drive, including rotated objects and distant
// tile origins. The editor can receive up to one MiB per message.
function nearby(minX,maxX,minZ,maxZ){
  return layout.objects.filter(o=>{
    const b=localBounds(o),yaw=o.yaw*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
    const extents=[[b.min[0],b.min[2],b.max[0],b.max[2]],...o.parts.map(p=>[
      (p.position[0]-p.size[0]/2)*o.size[0],(p.position[2]-p.size[2]/2)*o.size[2],
      (p.position[0]+p.size[0]/2)*o.size[0],(p.position[2]+p.size[2]/2)*o.size[2]])];
    const corners=extents.flatMap(([x0,z0,x1,z1])=>[[x0,z0],[x0,z1],[x1,z0],[x1,z1]])
      .map(([x,z])=>[o.position[0]+c*x+s*z,o.position[2]-s*x+c*z]);
    return corners.some(([x])=>x<=maxX)&&corners.some(([x])=>x>=minX)
      &&corners.some(([,z])=>z<=maxZ)&&corners.some(([,z])=>z>=minZ);
  });
}

function recovery(objects,suffix,sign){
  const slab=objects.find(o=>o.id.startsWith('south-bay-'+suffix+'-')&&o.terrain?.surface==='firm');
  const fill=objects.filter(o=>o.id.startsWith('south-bay-grade-'+suffix+'-')&&o.terrain?.surface==='grass');
  assert.ok(slab&&fill.length,'Missing installed I-5 pavement or grass verge for '+suffix);
  assert.equal(slab.yaw,0);
  const grass=landSurvey(fill),road=landSurvey([slab]);
  const surface=(x,z)=>road(x,z)??grass(x,z);
  // Odd vertices are the outside edge in the direction of travel.
  const rail=slab.terrain.points.filter((_,i)=>i%2).map(([x,,z])=>
    [slab.position[0]+x*slab.size[0],slab.position[2]+z*slab.size[2]]).sort((a,b)=>a[1]-b[1]);
  function edge(z){
    const i=rail.findIndex(p=>p[1]>=z),[x0,z0]=rail[i-1],[x1,z1]=rail[i];
    return x0+(x1-x0)*(z-z0)/(z1-z0);
  }
  // Start eight metres out on the dry bank. Arc across the edge at about
  // twenty degrees, then straighten in the first auxiliary lane.
  const points=Array.from({length:59},(_,d)=>{
    const z=(sign===1?500:558)+d*sign,t=Math.min(1,d/49);
    const x=edge(z)+sign*(-8+13*t*t*(3-2*t));
    return {x,y:surface(x,z),z};
  });
  return {...pilotCourse({points}),suffix,road,grass,surface};
}

// Start both cars in the dry flats at the south toe of SR-54. Climb across
// the bank, then arc right into the eastbound outside lane. Positions here
// are surveyed in metres along the road (s) and toward E Street (n).
function bankRecovery(objects,station,finish){
  const grass=landSurvey(objects.filter(o=>['grass','dirt','sand'].includes(o.terrain?.surface)));
  const road=landSurvey(objects.filter(o=>o.id.startsWith('south-bay-sr54-east-2-')&&o.terrain?.traffic));
  const surface=(x,z)=>road(x,z)??grass(x,z);
  const points=[];
  function point(s,n){
    const x=410+.8*s+.6*n,z=950-.6*s+.8*n;
    points.push({x,y:surface(x,z),z});
  }
  const radius=16;
  for(let n=200;n>=finish+radius;n--)point(station,n);
  for(let i=1;i<=32;i++){
    const t=i*Math.PI/64;
    point(station+radius*(1-Math.cos(t)),finish+radius*(1-Math.sin(t)));
  }
  for(let i=1;i<=12;i++)point(station+radius+i,finish+i*.08);
  return {...pilotCourse({points}),suffix:'sr54-east-2 at '+station,road,grass,surface};
}

function checkRecovery({objects,courses,name,check,drive,minRise=0}){
  const bounded={...layout,map_id:map,title:name,objects,groups:[],
    spawns:layout.spawns.slice(0,2).map((pad,i)=>{
      const a=courses[i].sample(0),b=courses[i].sample(2);
      return {...pad,position:[a.x,a.y,a.z],yaw:Math.atan2(b.x-a.x,b.z-a.z)*180/Math.PI};
    })};
  const document=JSON.parse(mapExport(lakeMap(bounded,'Installed Sweetwater pavement and graded fill with a public test server and synthetic mall descriptor')));

  test(check,()=>{
    assert.ok(Buffer.byteLength(JSON.stringify(document))<1024*1024-2048);
    for(const c of courses){
      const start=c.sample(0),end=c.sample(c.length);
      if(minRise)assert.ok(end.y-start.y>=minRise,'Route must start below the embankment');
      assert.equal(c.road(start.x,start.z),undefined);
      assert.ok(c.grass(start.x,start.z)>0);
      assert.ok(c.road(end.x,end.z)>0);
      let previous=start.y;
      for(let m=0;m<c.length;m+=.1){
        const {x,z}=c.sample(m),y=c.surface(x,z);
        assert.ok(y>0&&Math.abs(y-previous)<.075,'Missing or abrupt surface on '+c.suffix+' at '+[x,y,z]);
        previous=y;
      }
    }
  });

  test(drive,
    {skip:!binary&&'Set AVENSKY_TEST_GAME_BIN to the native fixture server',timeout:90000},async t=>{
      await withDrivers(async connect=>{
        const drivers=[await connect('VergeA','male'),await connect('VergeB','female')];
        const owner=drivers[0],{world_id}=await owner.ok('world_create',{map,name:'sweetwater-recovery',listed:true});
        await owner.ok('mode_join',{mode:'editor',map,hero:'brz'});
        await owner.ok('editor_apply',{world_id,document});
        await owner.ok('mode_leave');
        await spawnGroundedPair(drivers,world_id,map);
        const routes=drivers.map(driver=>{
          const [x,,z]=driver.vehicle().position;
          return courses.find(c=>Math.hypot(x-c.sample(0).x,z-c.sample(0).z)<2);
        });
        assert.ok(routes.every(Boolean)&&routes[0]!==routes[1],'Drivers must occupy separate starting areas');
        const base=drivers.map(d=>d.vehicle().position[1]);
        const progress=[0,0],peaks=[0,0],ticks=drivers.map(()=>new Set());
        const phases=drivers.map(()=>drivers.map(()=>[]));
        let maxWheelError=0,maxDeviation=0,seq=0;
        const deadline=Date.now()+60000;
        try{
          while(Date.now()<deadline){
            const controls=drivers.map((driver,i)=>{
              const car=driver.vehicle(),c=routes[i];
              const control=driveLane(c,{x:car.position[0],z:car.position[2],yaw:yawOf(car),speed:car.speed},progress[i]);
              progress[i]=control.metres;
              peaks[i]=Math.max(peaks[i],car.speed);
              return control;
            });
            for(const [j,observer] of drivers.entries()){
              ticks[j].add(observer.latest.get('snapshot').data.tick);
              for(const [i,driver] of drivers.entries()){
                const car=observedVehicle(observer,driver),[x,y,z]=car.position,c=routes[i];
                assert.equal(car.room_id,world_id);
                assert.equal(car.wheels.filter(w=>w.grounded).length,4,'Lost tire contact on '+c.suffix+' at '+car.position);
                const clearance=y-c.surface(x,z),guide=c.sample(progress[i]);
                assert.ok(clearance>.55&&clearance<1.5,'Unexpected chassis clearance '+clearance+' at '+car.position);
                maxDeviation=Math.max(maxDeviation,Math.hypot(x-guide.x,z-guide.z));
                assert.ok(maxDeviation<2.25,'Left the recovery path at '+car.position);
                let paved=0;
                for(const wheel of car.wheels){
                  const [wx,wy,wz]=wheel.position,top=c.road(wx,wz);
                  if(top!==undefined)paved++;
                  const error=Math.abs(wy-wheel.radius-(top??c.grass(wx,wz)));
                  assert.ok(error<.09,'Tire height mismatch '+error+' on '+c.suffix+' at '+wheel.position);
                  maxWheelError=Math.max(maxWheelError,error);
                }
                const phase=paved===0?'grass':paved===4?'pavement':'straddling',seen=phases[j][i];
                if(seen.at(-1)!==phase)seen.push(phase);
              }
            }
            if(drivers.every((d,i)=>routes[i].length-progress[i]<4&&d.vehicle().speed<.6)){
              for(const row of phases)for(const seen of row)assert.deepEqual(seen,['grass','straddling','pavement']);
              assert.ok(peaks.every(speed=>speed>4)&&ticks.every(values=>values.size>=60));
              const rises=drivers.map((d,i)=>d.vehicle().position[1]-base[i]);
              if(minRise)assert.ok(rises.every(v=>v>=minRise),'Both vehicles must climb the entire bank');
              t.diagnostic(JSON.stringify({rises,courses:routes.map(c=>c.suffix),progress,peaks,ticks:ticks.map(values=>values.size),
                maxWheelError,maxDeviation,phases}));
              return;
            }
            seq++;
            for(const [i,driver] of drivers.entries()){
              const car=driver.vehicle(),control=controls[i],remaining=routes[i].length-progress[i];
              const target=remaining<4?0:Math.min(6,Math.sqrt(Math.max(0,remaining-2)*5));
              driver.send({type:'input',seq,dt:1/30,steer:clamp(-control.steering*.68/.6,-1,1),
                throttle:car.speed<target?control.throttle:0,
                brake:target===0?1:Math.max(control.brake,clamp((car.speed-target)*.4,0,1)),
                handbrake:0,vehicleMask:1,playerMask:0});
            }
            await pause(33);
          }
          assert.fail('Recovery timed out '+JSON.stringify({progress,positions:drivers.map(d=>d.vehicle().position)}));
        }finally{
          for(const d of drivers)d.send({type:'input',seq:++seq,dt:1/30,steer:0,throttle:0,brake:1,handbrake:0,vehicleMask:1,playerMask:0});
        }
      });
    });
}

const i5=nearby(240,385,465,595);
checkRecovery({
  objects:i5,name:'I-5 shoulder recovery',
  courses:[recovery(i5,'i5-south-approach',1),recovery(i5,'i5-north-5-merge',-1)],
  check:'both I-5 approaches have dry, continuous ground from verge to lane',
  drive:'two BRZs recover from grass to opposing I-5 lanes under steering and throttle',
});
const east=nearby(470,645,860,1080);
checkRecovery({
  objects:east,name:'SR-54 bank recovery',minRise:18,
  courses:[bankRecovery(east,84,35),bankRecovery(east,102,37)],
  check:'the full SR-54 embankment connects dry low ground to eastbound pavement',
  drive:'two BRZs climb the SR-54 embankment and turn onto the eastbound outside lane',
});
