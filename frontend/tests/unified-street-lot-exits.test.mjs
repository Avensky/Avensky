import test from "node:test";
import assert from "node:assert/strict";
import {buildDrivingMap} from "../src/navigation/lanes/drivingLanes.ts";
import {emptyLayout,layoutJSON,parseLayoutText,partTransform} from "../src/worldBuilder/document/layoutDocument.ts";
import {colliderBox} from "../src/worldBuilder/generation/excavation.ts";
import {landSurvey,terrainFaces} from "../src/worldBuilder/generation/landSurvey.ts";
import {previewStreetBlock} from "../src/worldBuilder/generation/placeStreetBlock.ts";
import {buildStreetBlock,defaultDriveway,streetPresets} from "../src/worldBuilder/generation/streetBlock.ts";
import {streetSection,streetStandards} from "../src/worldBuilder/roads/streetSection.ts";

const base={...streetPresets[0].recipe,blocks:1,reserve:"driveway"};
const drives=objects=>objects.filter(o=>o.terrain?.traffic==="apron");
const near=(value,target)=>assert.ok(Math.abs(value-target)<.0002,value+" should be "+target);

test("Legacy driveway recipes lower both walks and support four wheels turning into the outer lanes",()=>{
  const recipe={...base,lanes:6,bikes:true,left:"none",right:"parallel"};
  const plan=buildStreetBlock(recipe), section=streetSection(recipe);
  assert.deepEqual(plan,buildStreetBlock({...recipe,driveway:defaultDriveway}));
  near(plan.width,section.width+16);
  assert.equal(drives(plan.objects).length,2);
  const survey=landSurvey(plan.objects);
  const slabs=plan.objects.filter(o=>o.solid).flatMap(o=>o.parts.filter(p=>p.solid!==false).map(p=>partTransform(o,p)));
  function height(x,z) {
    const levels=slabs.filter(({position:p,size:s})=>Math.abs(p[0]-x)<=s[0]/2 && Math.abs(p[2]-z)<=s[2]/2)
      .map(({position:p,size:s})=>p[1]+s[1]/2);
    return survey(x,z,Math.max(...levels));
  }
  for(const side of [-1,1]) {
    const {curb,outside}=section.side(side);
    const drive=drives(plan.objects).find(o=>Math.sign(o.position[0])===side);
    assert.equal(drive.terrain.surface,"firm");
    for(const [a,b,c] of terrainFaces([drive]))
      assert.ok((b[2]-a[2])*(c[0]-a[0])>(b[0]-a[0])*(c[2]-a[2]));
    // The quarter circles run from an 11.5 m mouth to a 6.5 m throat.
    const points=drive.terrain.points.map(p=>p.map((v,k)=>drive.position[k]+v*drive.size[k]));
    assert.equal(points.length,20);
    for(const [x,y,z] of points) {
      near(y,0);
      const d=Math.abs(x)-outside;
      if(d>2.51) {near(d,8); near(Math.abs(z),3.25);}
      else near(Math.hypot(5.75-Math.abs(z),2.5-d),2.5);
    }
    for(const x of [curb+.001,outside-.001])for(const sign of [-1,1]) {
      near(survey(side*x,5.75*sign),0);
      near(survey(side*x,7.5*sign),streetStandards.rise/2);
      near(survey(side*x,9.25*sign),streetStandards.rise);
    }
    // Geometric sweep of a 2.6 m wheelbase, from the lot across the entire
    // walk and bike lane to the outer through lane in its travel direction.
    const r=7.4,end=section.traffic-section.laneWidth/2, start=end+r;
    for(const axle of [-1.3,1.3])for(const wheel of [-.82,.82]) {
      for(let u=outside+6.5;u>start;u-=.1)near(height(side*(u-axle),wheel),0);
      for(let i=0;i<=96;i++) {
        const a=Math.PI*i/192,c=Math.cos(a),s=Math.sin(a);
        const x=side*(start-r*s-axle*c+wheel*s),z=-side*(r*(1-c)+axle*s+wheel*c);
        near(height(x,z),0);
      }
    }
  }
});

test("Each curb mode clears the full offset opening, preserves one-way parking and marks bike crossings",()=>{
  for(const side of [-1,1])for(const mode of ["none","parallel","diagonal"])for(const bikes of [false,true]) {
    const driveway={side:side<0?"left":"right",offset:side*12.35,width:4.8};
    const recipe={...base,driveway,bikes,left:mode,right:mode,lanes:{forward:0,backward:2}};
    const plan=buildStreetBlock(recipe),section=streetSection(recipe), {offset}=driveway;
    near(plan.width,section.width+8);
    const {objects}=plan, [drive]=drives(objects);
    assert.equal(drives(objects).length,1);
    near(drive.position[2],offset);
    const survey=landSurvey(objects);
    near(survey(side*(section.side(side).curb+1),offset),0);
    near(survey(-side*(section.side(-side).curb+1),offset),streetStandards.rise);
    const bays=objects.filter(o=>o.piece==="parking-bay" && Math.sign(o.position[0])===side);
    assert.equal(bays.length>0,mode!=="none");
    for(const bay of bays) {
      const a=bay.yaw*Math.PI/180;
      assert.ok(Math.cos(a)<0);
      const span=(Math.abs(Math.cos(a))*bay.size[2]+Math.abs(Math.sin(a))*bay.size[0])/2;
      assert.ok(Math.abs(bay.position[2]-offset)-span>=4.9+3.5-1e-6);
    }
    const green=objects.filter(o=>o.id.startsWith("cycle-"));
    assert.equal(green.length>0,bikes);
    for(const stripe of green) {
      assert.equal(stripe.solid,false);
      near(side*stripe.position[0]-stripe.size[0]/2,section.traffic+streetStandards.buffer);
      assert.ok(Math.abs(stripe.position[2]-offset)+stripe.size[2]/2<=4.9+1e-6);
    }
    for(const stripe of objects.filter(o=>o.id.startsWith("bike-") && Math.sign(o.position[0])===side))
      assert.ok(Math.abs(stripe.position[2]-offset)-stripe.size[2]/2>=4.9-1e-6);
    assert.equal(buildDrivingMap(objects).lanes.length,2);
  }
});

test("One selected block survives elevation, rotation and reopen, with clearance checked inside the lot",()=>{
  const driveway={side:"left",block:2,width:7.45678,offset:-9.15};
  const recipe={...base,blocks:3,join:"tee-right",driveway},plan=buildStreetBlock(recipe);
  const empty=emptyLayout("binational_practice"),origin=[300,8.5,500];
  const placed=previewStreetBlock(empty,plan,null,origin,90);
  assert.ok(!placed.previewOnly);
  const {objects}=parseLayoutText(layoutJSON(placed.layout));
  assert.equal(drives(objects).length,1);
  const [drive]=drives(objects),outside=streetSection(recipe).side(-1).outside;
  near(drive.position[0],origin[0]+driveway.offset);
  near(drive.position[2],origin[2]+outside+4);
  const survey=landSurvey(objects);
  for(const u of [-1,.1,4,7.9])near(survey(drive.position[0],origin[2]+outside+u),origin[1]);
  assert.equal(survey(drive.position[0]+driveway.width/2+.1,drive.position[2]),undefined);
  const obstacle=colliderBox("shed","building",drive.position,[1,2,1]);
  const conflict=previewStreetBlock({...empty,objects:[obstacle]},plan,null,origin,90);
  assert.match(conflict.previewOnly.reason,/overlaps shed/);
  assert.equal(drives(buildStreetBlock({...recipe,driveway:undefined}).objects).length,6);
});

test("Damaged settings and overlapping ramps fail before a driveway can cut the corner",()=>{
  for(const bad of [{width:2},{width:NaN},{width:13},{offset:Infinity},{side:"east"},{block:2},{block:0},{block:.5}])
    assert.throws(()=>buildStreetBlock({...base,driveway:{...defaultDriveway,...bad}}),/driveway/i);
  for(const offset of [-3,3])assert.throws(()=>buildStreetBlock({...base,left:"diagonal",length:40,
    driveway:{...defaultDriveway,offset}}),/corner/);
  assert.equal(drives(buildStreetBlock({...base,length:40,left:"diagonal",right:"diagonal"}).objects).length,2);
});

test("Both flares retain their tangents at fractional station rounding boundaries",()=>{
  for(const [width,offset] of [[3,.00015],[3.0005,0],[12,-8.00005]]) {
    const driveway={side:"both",width,offset};
    for(const drive of drives(buildStreetBlock({...base,driveway}).objects)) {
      near(drive.size[2],width+5);
      near(drive.size[0],8);
      assert.equal(drive.terrain.points.length,20);
      for(const p of drive.terrain.points.slice(-2))near(Math.abs(p[2]*drive.size[2]),width/2);
    }
  }
});
