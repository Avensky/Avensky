import assert from "node:assert/strict";
import test from "node:test";
import { emptyLayout, footprint, makePieceObject, parseLayout, pieceById } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { planWaterfrontParking } from "../src/worldBuilder/generation/waterfrontParking.ts";

function lawn(id = "shore-lawn", rows = [[4, 0, -11], [4, 0, 11]], far = 37) {
  return terrainPatch(id, "Seaside lawn", rows.map(([x,y,z]) => [[x,y,z], [far,y,z]]), "#668959", "terrain-grid", "grass");
}
const street = () => colliderBox("access", "road", [0,-.2,0], [8,.2,20], "#484948");
const plan = (parcel, road, extra = [], starts = []) => planWaterfrontParking([parcel,road,...extra], parcel, 0, starts);
const close = (a,b) => assert.ok(Math.abs(a-b) < .001, a + " versus " + b);

test("a visitor court joins the street and exposes native marked parking stalls on both sides of its aisle", () => {
  const parcel = lawn(), road = street(), pieces = plan(parcel,road);
  const [drive,apron,...bays] = pieces;
  assert.equal(bays.length,8);
  assert.equal(apron.piece,"garage-apron");
  assert.ok(apron.solid && drive.solid);
  assert.equal(drive.terrain.surface,"firm");
  const driveSurface = landSurvey([drive]), top = apron.position[1] + apron.size[1];
  for (const z of [-3.19,0,3.19]) {
    close(driveSurface(4,z),0);
    close(driveSurface(apron.position[0]-apron.size[0]/2,z),top);
  }
  for (const bay of bays) {
    assert.equal(bay.piece,"parking-bay");
    assert.ok(!bay.solid && bay.parts.every(p => p.solid === false));
    assert.ok(bay.size[0]>=2 && bay.size[0]<=4 && bay.size[2]>=4 && bay.size[2]<=8);
    assert.equal(Math.sign(Math.cos(bay.yaw*Math.PI/180)), Math.sign(bay.position[2]));
    assert.ok(Math.abs(bay.position[2]) - bay.size[2]/2 > 3.2, "clear two-way aisle");
    for (const [x,z] of footprint(bay)) assert.ok(Math.abs(x-apron.position[0]) <= apron.size[0]/2 && Math.abs(z) <= apron.size[2]/2);
  }
  assert.deepEqual(plan(parcel,road),pieces,"reproducible placement");
  const base = emptyLayout("harbor_loop");
  assert.doesNotThrow(() => parseLayout({...base, objects:[parcel,road,...pieces]}));
  assert.deepEqual(planWaterfrontParking([parcel,road,...pieces], parcel, 23), [], "prevents duplicates across seeds");
});

test("road-relative visitor parking survives rotation, edited parcel names, and long IDs", () => {
  const parcel = lawn("marina-".repeat(13) + "lawn"), road = street();
  const theta = .91, c=Math.cos(theta), s=Math.sin(theta);
  for (const item of [parcel,road]) {
    const [x,y,z]=item.position;
    item.yaw += theta*180/Math.PI;
    item.position = [84+c*x+s*z,y+3,25-s*x+c*z];
  }
  const lot = plan(parcel,road);
  assert.equal(lot.length,10);
  assert.ok(lot.every(o=>o.id.length<=96));
  const [drive,apron] = lot, support=landSurvey([drive]);
  close(support(84+c*4,25-s*4),3);
  close(support(84+c*9,25-s*9),apron.position[1]+apron.size[1]);
  parcel.name = "New waterfront playground";
  assert.deepEqual(plan(parcel,road,lot),[]);
});

test("the smaller court fits a shallow park and a narrow or concave park stays clear", () => {
  const road = street(), shallow = lawn("shallow", undefined, 22.2);
  assert.equal(plan(shallow,road).filter(o=>o.piece==="parking-bay").length,6);
  assert.deepEqual(plan(lawn("narrow", undefined, 16),road),[]);
  const notch = terrainPatch("notch","Park with inlet", [
    [-11,35], [-1,35], [0,14], [1,35], [11,35],
  ].map(([z,x])=>[[4,0,z],[x,0,z]]),"#668959","terrain-grid","grass");
  assert.deepEqual(plan(notch,road),[], "outer corners alone would miss the inlet");
});

test("existing water, people, trees, paths and buildings reserve both the driveway and court", () => {
  const parcel = lawn(), road = street();
  const path = terrainPatch("path","Park path", [[[-2,.02,1],[35,.02,1]],[[-2,.02,2],[35,.02,2]]],
    "#626266","terrain-grid","firm");
  for (const obstacle of [
    colliderBox("pool","excavated-water",[17,-.2,0],[40,.4,40],"#609389",0,false),
    colliderBox("bench","stage-prop-166",[6,0,0],[1,1,3]),
    colliderBox("tree","stage-tree-sycamore",[17,0,3],[4,6,5],"#629371",35,false),
    colliderBox("kiosk","building",[17,0,3],[3,4,3]), path,
  ]) assert.deepEqual(plan(parcel,road,[obstacle]),[],obstacle.name);
  assert.deepEqual(plan(parcel,road,[],[[9,0,0]]),[]);
  assert.equal(plan(parcel,road,[colliderBox("water","coastal-water-visual",[17,-2.1,0],[40,.1,40],"#609389",0,false)]).length,10);
});

test("only usable at-grade frontage and a dry, sufficiently level grass surface qualify", () => {
  const parcel = lawn(), road = street();
  assert.deepEqual(planWaterfrontParking([parcel],parcel,8),[]);
  for (const name of ["freeway","bridge","tunnel","viaduct"]) {
    assert.deepEqual(plan(parcel,{...road,name}),[]);
  }
  assert.deepEqual(plan(parcel,{...road,solid:false}),[]);
  assert.deepEqual(plan(parcel,{...road,position:[0,3,0]}),[]);
  assert.deepEqual(plan({...parcel,terrain:{...parcel.terrain,surface:"sand"}},road),[]);
  assert.deepEqual(plan(lawn("steep",[[4,0,-11],[4,1.9,11]]),road),[]);
  const peak = terrainPatch("crest","Abrupt crest", [-11,11].map(z => [[4,0,z],[6.2,.6,z],[9,0,z],[37,0,z]]),
    "#668959","terrain-grid","grass");
  assert.deepEqual(plan(peak,road),[], "terrain would pierce the access drive");
  let checked=0;
  assert.deepEqual(planWaterfrontParking([parcel,road],parcel,0,[],(x,z,y) => {
    checked++;
    assert.ok(x>=15 && x<20 && Math.abs(z)<.001 && Math.abs(y)<.001);
    return false;
  }),[]);
  assert.ok(checked>0,"band checked at the parking court");
});


test("street cross sections join at the physical lane edge and reject curbs across the mouth", () => {
  const piece = pieceById("section-street-4");
  const street = makePieceObject(piece, "marina-avenue", "Marina Avenue", [0,-.34,0], 0);
  const half = street.size[0]/2, parcel = lawn("avenue-park", [[half,0,-20],[half,0,20]], half+37);
  const open = plan(parcel, street);
  assert.ok(open.some(o => o.piece === "parking-bay"), "divided street has open frontage outside its median");
  const drive = open[0], z = drive.position[2];
  close(landSurvey([drive])(half,z),0);
  for (const x of [half-1,half+.3]) {
    const curb = colliderBox("curb","sidewalk",[x,0,0],[.3,.2,40]);
    assert.deepEqual(plan(parcel,street,[curb]),[], "separate curb blocks the lane crossing");
    const raised = {...street, parts:[...street.parts,{shape:"box",solid:true,
      position:[x/street.size[0],.44/street.size[1],0], size:[.3/street.size[0],.2/street.size[1],1]}]};
    assert.deepEqual(plan(parcel,raised),[], "curb inside street piece blocks the lane crossing");
  }
  const junction = pieceById("junction-bend-4");
  assert.deepEqual(plan(parcel,makePieceObject(junction,"corner","Corner",[0,-.34,0],0)),[]);
});

test("an east-west coastal slab and an inclined local-X road each join their actual surface", () => {
  const street = colliderBox("coast","coastal-road",[0,-.2,0],[24,.2,8],"#484948");
  const shore = terrainPatch("park","Marina park", [[[-11,0,4],[11,0,4]],[[-11,0,37],[11,0,37]]],
    "#668959","terrain-grid","grass");
  const [drive,apron] = plan(shore,street);
  assert.ok(apron.position[2]>4);
  for (const x of [-3.1,0,3.1]) close(landSurvey([drive])(x,4),0);
  const incline = {...street, piece:"excavated-road", parts:[{...street.parts[0], rise:.6}]};
  const slope = terrainPatch("grass","Sloping shore", [[[-11,-.055,4],[11,.055,4]],[[-11,-.055,37],[11,.055,37]]],
    "#668959","terrain-grid","grass");
  const [ramp] = plan(slope,incline);
  const surface = landSurvey([ramp]);
  for (const x of [-3.1,0,3.1]) close(surface(x,4),x*.005);
});
