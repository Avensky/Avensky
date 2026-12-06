import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import { threeCityBuildings } from '../src/worldBuilder/generation/threeCityBuildings.ts';
import { installThreeCityParking, threeCityParkingAssignment } from '../src/worldBuilder/generation/threeCityParking.ts';
import { liveDrivingMap } from '../src/navigation/lanes/liveDrivingMap.ts';
import { drivingDirections } from '../src/navigation/lanes/drivingDirections.ts';
import { installThreeCityStreetFood } from '../src/worldBuilder/generation/threeCityStreetFood.ts';
import { cityServiceRoutes } from '../src/navigation/lanes/cityServiceRoutes.ts';
import { terrainIndices } from '../src/worldBuilder/document/terrainGrid.ts';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const map = read('../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json');
const catalog = read('../../avenlab-server/src/assets/models/tricity-buildings.json');
const garages = read('../../avenlab-server/src/assets/models/placement-colliders.json');
const survey = read('./fixtures/three-cities-drive.json');

// Model the same supported shape families as authored_layout.rs for this installed map.
// Keeping each authored object on its body identifies the actual surface under each wheel.
function makeWorld(layout = map.authored_layout) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const assets = new Map([...catalog.assets, ...garages.assets].map(asset => [asset.id, asset]));
  const mesh = (vertices, indices) => RAPIER.ColliderDesc.trimesh(
    Float32Array.from(vertices.flat()), Uint32Array.from(indices.flat()),
  );
  for (const object of layout.objects.filter(o => o.solid)) {
    const halfYaw = object.yaw * Math.PI / 360;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed()
      .setTranslation(...object.position)
      .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }));
    body.userData = object;
    const scalePoint = point => point.map((value, i) => value * object.size[i]);
    if (object.model) {
      const asset = assets.get(object.model.asset);
      assert.ok(asset, object.model.asset);
      for (const part of asset.colliders) {
        if (!object.model.visible[part.role] || !object.model.collision[part.role]) continue;
        const vertices = part.vertices.map(p => scalePoint(p).map((v, i) => v / asset.size[i]));
        world.createCollider(mesh(vertices, part.indices), body);
      }
      continue;
    }
    if (object.terrain) {
      world.createCollider(mesh(object.terrain.points.map(scalePoint), terrainIndices(object.terrain)), body);
    }
    for (const part of object.parts.filter(p => p.solid !== false)) {
      assert.equal(part.shape, 'box', 'extend the probe for the new authored shape');
      const [hx, hy, hz] = scalePoint(part.size).map(v => v / 2);
      let shape;
      if (part.rise != null) {
        const dy = part.rise * object.size[1] / 2;
        const vertices = [];
        for (const side of [-1, 1]) for (const y of [-hy, hy]) for (const z of [-hz, hz]) {
          vertices.push(side * hx, y + side * dy, z);
        }
        shape = RAPIER.ColliderDesc.convexHull(Float32Array.from(vertices));
      } else {
        shape = RAPIER.ColliderDesc.cuboid(hx, hy, hz);
      }
      world.createCollider(shape.setTranslation(...scalePoint(part.position)), body);
    }
  }
  world.step();
  return world;
}

// A low-speed geometric envelope for planning until the source Volvo rig is
// available. The fifth wheel follows the GPS line and the unsteered bogie
// follows the hitch at fixed separation, so the trailer cuts inside each turn.
function checkArticulatedRoute(world, route, support) {
  const tractor = new RAPIER.Cuboid(1.275, 1.7, 3.1);
  const trailer = new RAPIER.Cuboid(1.275, 1.7, 6.5);
  const hitchToAxle = 8.5, rearOverhang = 3;
  function heading(a, b) {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    return {x: (b.x - a.x)/length, z: (b.z - a.z)/length};
  }
  function offset(p, forward, side, along) {
    return {x: p.x + forward.z*side + forward.x*along, z: p.z - forward.x*side + forward.z*along};
  }
  function clear(shape, xz, direction, roadY) {
    const yaw = Math.atan2(direction.x, direction.z)/2;
    const hit = world.intersectionWithShape({...xz, y: roadY + 2}, {x: 0, y: Math.sin(yaw), z: 0, w: Math.cos(yaw)}, shape);
    assert.ok(!hit, `${route.name} body hits ${hit?.parent().userData.id} at ${xz.x}, ${xz.z}`);
  }
  const {points} = route;
  let axle = offset(points[0], heading(points[0], points[1]), 0, -hitchToAxle);
  let unchecked = 0, peakAngle = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i-1], b = points[i], tractorHeading = heading(a,b);
    const length = Math.hypot(b.x - a.x, b.z - a.z), steps = Math.ceil(length/.25);
    for (let j = 1; j <= steps; j++) {
      const t = j/steps, y = a.y + (b.y-a.y)*t;
      const hitch = {x: a.x + (b.x-a.x)*t, z: a.z + (b.z-a.z)*t};
      const trailerHeading = heading(axle, hitch);
      axle = offset(hitch, trailerHeading, 0, -hitchToAxle);
      const dot = tractorHeading.x*trailerHeading.x + tractorHeading.z*trailerHeading.z;
      const angle = Math.acos(Math.max(-1, Math.min(1, dot))) * 180/Math.PI;
      peakAngle = Math.max(peakAngle, angle);
      unchecked += length/steps;
      if (unchecked < (angle > 5 ? .25 : 2) && j !== steps) continue;
      unchecked = 0;
      for (const side of [-1.1, 1.1]) {
        const wheel = offset(axle, trailerHeading, side, 0);
        support(route.name + ' trailer axle', wheel.x, y, wheel.z);
      }
      clear(tractor, offset(hitch, tractorHeading, 0, 1.65), tractorHeading, y);
      clear(trailer, offset(axle, trailerHeading, 0, 6.5-rearOverhang), trailerHeading, y);
    }
  }
  assert.ok(peakAngle < 60, `${route.name}: ${peakAngle}° articulation`);
}

test('both wheel tracks reach all three districts, the viaduct, lower crossing, tunnel and civic P1', async t => {
  await RAPIER.init();
  const world = makeWorld();
  t.after(() => world.free());
  let samples = 0;
  function support(label, x, y, z, from = y + 0.8, expectedId, tolerance = 0.12) {
    const hit = world.castRayAndGetNormal(new RAPIER.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), 9, true);
    assert.ok(hit, `${label} lacks driving support at ${x}, ${z}`);
    const height = from - hit.toi;
    const object = hit.collider.parent().userData;
    assert.ok(hit.normal.y > 0.8 && Math.abs(height - y) < tolerance,
      `${label} hits ${object.id} at ${height.toFixed(3)} m, expected ${y.toFixed(3)} m at ${x}, ${z}`);
    if (expectedId) assert.equal(object.id, expectedId);
    samples++;
  }
  for (const marker of [...map.team_spawns.red, ...map.team_spawns.blue]) {
    for (const dx of [-1.15, 1.15]) for (const dz of [-0.8, 0.8]) {
      support('spawn', marker.local[0] + dx, marker.surface_y, marker.local[1] + dz);
    }
  }
  for (const [x, y, z] of survey.destinations) support('destination', x, y, z);
  for (const { id, points } of survey.roads) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const length = Math.hypot(dx, dz), steps = Math.ceil(length / 6);
      for (let j = 0; j <= steps; j++) {
        const [x, y, z] = a.map((value, k) => value + (b[k] - value) * j / steps);
        for (const offset of [-1.1, 1.1]) {
          support(id, x - dz * offset / length, y, z + dx * offset / length);
        }
      }
    }
  }
  const grid = liveDrivingMap(map, '', 0, 0);
  for (const route of cityServiceRoutes(grid)) {
    const {name, points} = route;
    if (route.articulated) checkArticulatedRoute(world, route, support);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
      const steps = Math.ceil(length / 4);
      for (let j = 0; j < steps; j++) {
        for (const wheel of [-1.15, 1.15]) {
          support(name, a.x + dx*j/steps - dz*wheel/length, a.y + (b.y-a.y)*j/steps,
            a.z + dz*j/steps + dx*wheel/length);
        }
      }
    }
  }
  // A ray from above street level must reach the ramp even at the bottom of the cut.
  for (const [x, y] of survey.garageRamp.slice(1, -1)) {
    for (const z of [-26.5, -24.5, -22.5]) support('garage entrance', x, y, z, 1.2);
  }
  for (const x of [1625.5, 1634, 1642]) support('P1', x, -5.94, -24.5, -2.3, 'p1-floor');
  // Eastbank's south footway stays continuous across the truck entrance.
  // Its crossfall bridges the 27 mm height difference between the lane and yard.
  const quayPoint = (x, z) => ({x, z, y: .06 + .027 * Math.max(0, Math.min(1, (z - 36) / 5))});
  for (const x of [1205, 1213, 1220]) {
    for (const [z, id] of [[35.99, 'drivable-city-3-avenue-3-0'], [36.01, 'sidewalk-curve-75-0'],
      [38.5, 'sidewalk-curve-75-0'], [40.99, 'sidewalk-curve-75-0'], [41.01, 'eastbank-quay-north-gate'],
      [45.79, 'eastbank-quay-north-gate'], [45.81, 'new-paving-569']]) {
      support('quay entrance', x, quayPoint(x,z).y, z, 1, id, .003);
    }
  }
  // Both directions turn between the eastbound lane and the aisle between container stacks.
  const arc = Array.from({length: 19}, (_, i) => i * Math.PI / 36);
  const turns = [
    {name: 'quay arrival', points: [quayPoint(1187,32.5),
      ...arc.map(a => quayPoint(1198 + 15*Math.sin(a), 47.5 - 15*Math.cos(a))), quayPoint(1213,115)]},
    {name: 'quay departure', points: [quayPoint(1213,109),
      ...arc.map(a => quayPoint(1228 - 15*Math.cos(a), 47.5 - 15*Math.sin(a))), quayPoint(1245,32.5)]},
  ];
  for (const turn of turns) checkArticulatedRoute(world, turn, support);
  assert.equal(survey.roads.length, 25);
  assert.equal(survey.destinations.length, 16);
  t.diagnostic(`${samples} samples on ${world.colliders.len()} colliders`);
});

test('street-food pitches keep the full cart off the road and a continuous 1.5 m walking strip open', async t => {
  await RAPIER.init();
  const layout = installThreeCityStreetFood(map.authored_layout);
  const world = makeWorld(layout);
  t.after(() => world.free());
  const pitches = [
    ['food-cart-north-market-dogs','city-paving-223'],
    ['food-cart-west-shops-grill','city-paving-362'],
    ['food-cart-garden-grill','city-paving-343'],
    ['food-cart-library-square-lunch','new-paving-522'],
    ['food-cart-works-plaza-dogs','new-paving-583'],
  ];
  const identity = {x:0,y:0,z:0,w:1};
  function intersections(center,halfSize) {
    const colliders=[];
    const shape=new RAPIER.Cuboid(halfSize[0],halfSize[1],halfSize[2]);
    world.intersectionsWithShape({x:center[0],y:center[1],z:center[2]},identity,shape,collider=>{
      colliders.push(collider.parent().userData);
      return true;
    });
    return colliders;
  }
  for (const [cartId,walkId] of pitches) {
    const cart=layout.objects.find(o=>o.id===cartId), walk=layout.objects.find(o=>o.id===walkId);
    assert.ok(cart && walk && cart.solid && walk.solid);
    const angle=cart.yaw*Math.PI/180,c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
    const cartSize=[c*cart.size[0]+s*cart.size[2],cart.size[1],s*cart.size[0]+c*cart.size[2]];
    const top=walk.position[1]+walk.size[1];
    assert.ok(Math.abs(top-cart.position[1])<.005);
    for (const axis of [0,2]) {
      assert.ok(Math.abs(cart.position[axis]-walk.position[axis])+cartSize[axis]/2<=walk.size[axis]/2,
        cartId+" extends beyond its designated sidewalk");
    }
    // Test the complete footprint down to road level, including all four corners.
    const underCart=intersections([cart.position[0],top-.1,cart.position[2]], [cartSize[0]/2,.15,cartSize[2]/2]);
    assert.ok(underCart.some(o=>o.id===walkId));
    assert.ok(underCart.every(o=>!['road','intersection','excavated-road'].includes(o.piece)),cartId+" overlaps driving pavement");

    const along=walk.size[0]>walk.size[2]?0:2, across=2-along;
    const towardCenter = Math.sign(walk.position[across]-cart.position[across]);
    const center=[...cart.position], radius=[0,.85,0];
    center[across]+=towardCenter*(cartSize[across]/2+.80);
    assert.ok(Math.abs(center[across]-walk.position[across])+.75<=walk.size[across]/2,cartId+" narrows the sidewalk");
    center[1]=top+.90;
    radius[across]=.75;
    radius[along]=cartSize[along]/2+1;
    const blocked=intersections(center,radius);
    assert.equal(blocked.length,0,`${cartId}: pedestrian strip blocked by ${blocked.map(o=>o.id).join(', ')}`);
    for (const side of [-1,1]) for (const end of [-1,0,1]) {
      const point=[...center];
      point[along]+=end*radius[along];
      point[across]+=side*.74;
      const hit=world.castRay(new RAPIER.Ray({x:point[0],y:top+.25,z:point[2]}, {x:0,y:-1,z:0}),.3,true);
      assert.ok(hit && Math.abs(hit.toi-.25)<.02,`${cartId}: unsupported walking strip`);
    }
  }
});

test('all player properties have a supported underground bay, clear headroom and a drivable GPS approach', async t=>{
  await RAPIER.init();
  const layout=map.authored_layout, world=makeWorld(layout);
  t.after(()=>world.free());
  const properties=threeCityBuildings(layout).filter(b=>b.playerProperty);
  const garage=liveDrivingMap(map,"",0,0);
  const identity={x:0,y:0,z:0,w:1};
  function clear(x,y,z,width,length,height,label) {
    const hits=[];
    world.intersectionsWithShape({x,y:y+.16+height/2,z},identity,new RAPIER.Cuboid(width/2,height/2,length/2),
      collider=>{hits.push(collider.parent().userData.id);return true;});
    assert.deepEqual(hits,[],label+" touches "+hits.join(","));
  }
  function support(x,z,floor,ceiling,label) {
    const hit=world.castRayAndGetNormal(new RAPIER.Ray({x,y:ceiling,z},{x:0,y:-1,z:0}),10,true);
    assert.ok(hit && Math.abs(ceiling-hit.toi-floor)<.10 && hit.normal.y>.94,
      label+": wanted "+floor+" got "+(hit&&ceiling-hit.toi)+" from "+hit?.collider.parent().userData.id);
  }
  assert.equal(properties.length,56);
  const seen=new Set();
  for(const building of properties) {
    const assignment=threeCityParkingAssignment(layout.objects,building.id);
    assert.ok(assignment,building.id);
    const {bayId,position:[x,y,z]}=assignment;
    assert.ok(!seen.has(bayId));seen.add(bayId);
    assert.ok(y < -4);
    for(const dx of [-.8,.8]) for(const dz of [-1.7,1.7]) support(x+dx,z+dz,y,y+1.8,bayId);
    clear(x,y,z,1.9,4.8,2.6,bayId);
    const spawn=layout.spawns.find(s=>s.team===(building.blockId.startsWith("C3-")?"blue":"red"));
    const [sx,sy,sz]=spawn.position;
    const route=drivingDirections(garage,{x:sx,y:sy,z:sz},spawn.yaw*Math.PI/180,{x,y,z,parkingBayId:bayId});
    assert.ok(route?.length>5,"Missing legal street-to-basement route to "+bayId);
    assert.ok(route.some(p=>p.y>=0) && route.at(-1).y< -4);
  }
  for(const [street,alley] of [[-1480,-21.5],[-1090,81.5]]) {
    for(let at=26;at<=69.75;at+=.25) {
      const y=at<29?.095-(at-26)*.05:at<67?-.055-(at-29)*(4.045/38):-4.10-(at-67)*.05;
      for(const dz of [-2.35,-.7,.7,2.35]) {
        // Start above street level to detect any leftover lid over the opening.
        support(street+at,alley-7.5+dz,y,1.2,"Ramp "+street);
      }
      clear(street+at,y,alley-7.5,1.2,4.8,2.2,"Ramp "+street);
    }
  }
  const visitorLots=layout.objects.filter(o=>o.id.startsWith("resident-visitors-"));
  assert.equal(visitorLots.length,9);
  for(const lot of visitorLots) {
    const [x,,z]=lot.position, block=lot.id.replace("resident-visitors-","");
    const visitors=layout.objects.filter(o=>o.piece==="parking-bay" && o.id.startsWith("visitor-bay-"+block+"-"));
    assert.equal(visitors.length,4,lot.id);
    assert.equal(visitors.filter(o=>o.size[0]>=3.6).length,1);
    const spawn=layout.spawns.find(s=>s.team==="red"), [sx,sy,sz]=spawn.position;
    for(const bay of visitors){
      const [vx,vy,vz]=bay.position;
      for (const dx of [-.82,.82]) for (const dz of [-1.7,1.7]) support(vx+dx,vz+dz,vy,1.2,bay.id);
      clear(vx,vy,vz,2.1,5.1,2.1,bay.id);
      const route=drivingDirections(garage,{x:sx,y:sy,z:sz},spawn.yaw*Math.PI/180,
        {x:vx,y:vy,z:vz,parkingBayId:bay.id});
      assert.ok(route?.length>3,"Missing visitor route to "+bay.id);
    }
    // The approach immediately behind the stripes also stays open.
    clear(x,.085,z+2.0,12,3,2.1,lot.id+" apron");
  }
  t.diagnostic("56 physical bays, 36 visitor spaces, both directions of the two new P1 ramps");
});

test('missing or moved parking pieces cannot offer assignments, and partially installed garages are rejected',()=>{
  const base=map.authored_layout, properties=threeCityBuildings(base).filter(b=>b.playerProperty);
  const ash=properties.find(b=>threeCityParkingAssignment(base.objects,b.id)?.garage==="Ash Street P1");
  const bayId=threeCityParkingAssignment(base.objects,ash.id).bayId;
  const gone=id=>base.objects.filter(o=>o.id!==id);
  assert.equal(threeCityParkingAssignment(gone("resident-ash-ramp"),ash.id),null);
  assert.equal(threeCityParkingAssignment(gone(bayId),ash.id),null);
  for(const id of ["resident-ash-ramp",bayId]){
    const moved=base.objects.map(o=>o.id===id?{...o,position:[o.position[0],o.position[1]+3,o.position[2]]}:o);
    assert.equal(threeCityParkingAssignment(moved,ash.id),null);
  }
  assert.throws(()=>installThreeCityParking({...base,objects:gone("resident-ash-aisle")}),/Incomplete Three Cities/);
  assert.equal(installThreeCityParking(base),base);
});

test('Three Cities retail parking and public service destinations have drivable approaches', async t => {
  await RAPIER.init();
  const world = makeWorld();
  t.after(() => world.free());
  // Three control points locate the street, turn-in and inside aisle in world metres.
  const approaches = [
    ['galleria-court', [[-110,-91],[-124,-91],[-228,-91]]],
    ['arcade-court', [[-110,95],[-124,95],[-228,95]]],
    ['orchard-court', [[-1220,-21.5],[-1209,-21.5],[-1155,-21.5]]],
    ['ridge-court', [[-1090,-21.5],[-1079,-21.5],[-1025,-21.5]]],
    ['exchange-court', [[1180,-24.5],[1191,-24.5],[1245,-24.5]]],
    ['assembly-court', [[1310,-24.5],[1321,-24.5],[1375,-24.5]]],
    ['library-square-parking', [[-1300,-74],[-1300,-59.8],[-1285,-59.8]]],
    ['works-plaza-parking', [[1490,-80],[1490,-65.8],[1505,-65.8]]],
  ];
  const objects=new Map(map.authored_layout.objects.map(o=>[o.id,o]));
  let stalls=0;
  function vehiclePath(label, a, b, yaw) {
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]), steps=Math.max(1,Math.ceil(length/.75));
    const heading=yaw ?? Math.atan2(b[0]-a[0],b[1]-a[1]), rotation={x:0,y:Math.sin(heading/2),z:0,w:Math.cos(heading/2)};
    let priorY;
    for(let i=0;i<=steps;i++){
      const x=a[0]+(b[0]-a[0])*i/steps,z=a[1]+(b[1]-a[1])*i/steps;
      const ground=world.castRayAndGetNormal(new RAPIER.Ray({x,y:1,z},{x:0,y:-1,z:0}),2,true);
      assert.ok(ground && ground.normal.y>.96,label+' lacks road support at '+x+','+z);
      const y=1-ground.toi;
      assert.ok(y>-.21 && y<.20 && (priorY===undefined || Math.abs(y-priorY)<.115),label+' abrupt grade at '+x+','+z+' height '+y);
      const obstacle=world.intersectionWithShape({x,y:y+.97,z},rotation,new RAPIER.Cuboid(.95,.6,2.15));
      assert.ok(!obstacle,label+' body hits '+obstacle?.parent().userData.id+' at '+x+','+z);
      priorY=y;
    }
  }
  for(const [id,points] of approaches) {
    const group=map.authored_layout.groups.find(g=>g.id===id);
    const spaces=group.objectIds.map(key=>objects.get(key)).filter(o=>o.piece==='parking-bay');
    assert.ok(spaces.length>=8);
    for(let i=1;i<points.length;i++)vehiclePath(id,points[i-1],points[i]);
    const [entryX,aisleZ]=points.at(-1), bayCenters=spaces.map(o=>o.position[0]);
    vehiclePath(id,[entryX,aisleZ],[Math.min(...bayCenters),aisleZ]);
    vehiclePath(id,[entryX,aisleZ],[Math.max(...bayCenters),aisleZ]);
    for(const o of spaces) {
      const [x,,z]=o.position;
      assert.ok(o.size[0]>=2.74 && o.size[2]>=5.48 && !o.solid && o.parts.length);
      vehiclePath(o.id,[x,aisleZ],[x,z],o.yaw*Math.PI/180);
      stalls++;
    }
  }
  assert.equal(stalls,112);
  // Drive through each new curb cut to its service point using the actual
  // garage floor/walls and staging-scenery collision from the installed map.
  const serviceApproaches = [
    ['Quality Fuels', [[1211,-79],[1211,-103],[1211,-118]]],
    ['Foundry Auto Repair', [[1604,-79],[1604,-118]]],
    ['Eastbank Performance', [[1668,-79],[1668,-118]]],
    ['Eastbank Cab Dispatch', [[1340,30],[1340,52],[1340,65]]],
    ['Eastbank Bus Depot', [[1471,30],[1471,52],[1471,65]]],
    ['Freight Street Distribution', [[1310,-130],[1331,-130]]],
    ['Foundry Refinery entrance', [[1510,-202],[1510,-216]]],
    ['West Ridge Precinct', [[-1155,-21.5],[-1118.2,-21.5],[-1118.2,-35]]],
    ['Eastbank Port Police', [[1375,-24.5],[1411.8,-24.5],[1411.8,-10]]],
  ];
  for (const [name, points] of serviceApproaches) {
    for (let i=1; i<points.length; i++) vehiclePath(name, points[i-1], points[i]);
  }
  // Both outdoor pump islands also admit the stopped vehicle's center to the
  // same footprint used by the server's authored fuel service.
  const filling=objects.get('public-gas-canopy');
  assert.equal(filling.piece,'fuel-station');
  for (const laneX of [1207.1,1214.9]) {
    vehiclePath('fuel island',[laneX,-93],[laneX,-103]);
    assert.ok(Math.abs(laneX-filling.position[0])<=filling.size[0]*.3);
  }
  for (const [shop,group] of [['galleria-clothing','galleria-court'],['arcade-clothing','arcade-court']]) {
    const plaza=map.authored_layout.groups.find(g=>g.id===group);
    for(const id of [shop,shop+'-sign',shop+'-rack',shop+'-gate']) assert.ok(plaza.objectIds.includes(id));
    assert.ok(objects.get(shop).model && objects.get(shop).destruction?.enabled);
  }
  t.diagnostic(stalls+' marked parking returns and '+serviceApproaches.length+' public service drives');
});
