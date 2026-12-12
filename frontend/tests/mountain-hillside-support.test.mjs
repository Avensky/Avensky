import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {hillsideSupport} from "../scripts/mountain-hillside-support.mjs";

const fixture=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-pavement.json",import.meta.url)));
const review={
  pathProfile:path=>({maxGrade:Math.abs(path.at(-1)[1]-path[0][1])/Math.hypot(path.at(-1)[0]-path[0][0],path.at(-1)[2]-path[0][2])}),
  crestIntrusion:()=>({intrusionM:0,stationM:0}),
};
test("separate low-car and truck tracks follow the hillside surface despite a level plan",()=>{
  const report=hillsideSupport(fixture,review);
  assert.equal(report.basis,"synthetic");
  assert.equal(report.passes,true);
  for (const vehicle of report.vehicles) {
    assert.equal(vehicle.tracks.length,2);
    for (const track of vehicle.tracks) assert.ok(Math.abs(track.grade-.08)<1e-6);
  }
});
test("wheel support stops at a missing strip without bridging the survey gap",()=>{
  const [rows]=fixture.strips;
  const next=rows.slice(1).map(row=>row.map(([x,y,z])=>[x+.25,y,z]));
  const report=hillsideSupport({...fixture,strips:[rows.slice(0,2),next]},review);
  assert.equal(report.passes,false);
  for (const v of report.vehicles) for (const t of v.tracks) assert.equal(t.issue,"coverage-gap");
});
test("bare earth, unknown datum, missing observations and design-only inputs cannot establish pavement support",()=>{
  for (const override of [{surface:"bare-earth"},{datum:""},{strips:[]},{strips:[[[[0,0,0]],[]]]},{basis:"design"}])
    assert.throws(()=>hillsideSupport({...fixture,...override},review));
});

test("a dropped intermediate row cannot become a ten metre pavement chord",()=>{
  const [[start,,end]]=fixture.strips;
  assert.throws(()=>hillsideSupport({...fixture,strips:[[start,end]]},review),/spacing outside coverage/);
});

test("missing pavement columns cannot supply interpolated support across an unsurveyed lane",()=>{
  const input={...fixture,maxColumnSpacingM:2};
  const dropped=input.strips.map(rows=>rows.map(row=>[row[0],row[2]]));
  assert.throws(()=>hillsideSupport({...input,strips:dropped},review),/strip 0 row 0 columns 0-1.*4 m/);
  const complete=hillsideSupport(input,review);
  assert.deepEqual(complete.vehicles.map(v=>v.passes),[true,true]);
  assert.equal(complete.maxColumnSpacingM,2);
});

test("survey intake requires a transverse coverage limit and rejects collapsed returns",()=>{
  for (const maxColumnSpacingM of [undefined,null,NaN,0,-1])
    assert.throws(()=>hillsideSupport({...fixture,basis:"survey",maxColumnSpacingM},review),/column spacing/i);
  const duplicate=fixture.strips.map(rows=>rows.map(row=>[row[0],row[0],row[2]]));
  assert.throws(()=>hillsideSupport({...fixture,maxColumnSpacingM:4,strips:duplicate},review),/strip 0 row 0 columns 0-1.*0 m/);
});

test("an off-center pavement ridge can ground a low car between two fully supported tire tracks",()=>{
  const ridge=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-crown.json",import.meta.url)));
  const result=hillsideSupport(ridge,review);
  assert.deepEqual(result.vehicles.map(v=>v.passes),[false,true]);
  for (const [i,vehicle] of result.vehicles.entries()) {
    assert.ok(vehicle.tracks.every(track=>track.passes));
    const {worst}=vehicle.transverse;
    assert.equal(worst.stationM,5);
    assert.ok(Math.abs(worst.point[2]-.35)<1e-6);
    assert.ok(Math.abs(worst.marginM-[-.04,.16][i])<1e-6);
  }
});

test("supported tire tracks on separate strips leave transverse clearance unresolved",()=>{
  const strip=(near,far)=>[0,5,10].map(x=>[near,far].map(z=>[x,.08*x+.02*z,z]));
  const result=hillsideSupport({...fixture,strips:[strip(-2,.2),strip(.4,2)]},review);
  for (const vehicle of result.vehicles) {
    assert.ok(vehicle.tracks.every(track=>track.passes));
    assert.equal(vehicle.passes,false);
    assert.equal(vehicle.transverse.evidence.issue,"coverage-gap");
    assert.equal(vehicle.transverse.cut,"transverse");
    assert.equal(vehicle.transverse.stationM,0);
  }
});

test("a surveyed row between sparse alignment vertices still gets a transverse clearance check",()=>{
  const ridge=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-crown.json",import.meta.url)));
  const [start,,end]=ridge.centerXZ;
  for (const centerXZ of [[start,end],[end,start]]) {
    const result=hillsideSupport({...ridge,centerXZ},review);
    const [low,truck]=result.vehicles;
    assert.equal(low.transverse.passes,false);
    assert.equal(truck.transverse.passes,true);
    assert.equal(low.transverse.worst.stationM,5);
    assert.ok(Math.abs(low.transverse.worst.point[2]-.35)<1e-6);
  }
});

test("pavement rows that double back cannot certify either vehicle",()=>{
  const rows=[0,5,3,8,10].map(x=>[-2,0,2].map(z=>[x,.08*x+.02*z,z]));
  const input={...fixture,strips:[rows],maxColumnSpacingM:2};
  assert.throws(()=>hillsideSupport(input,review),/strip 0 row 1 column 0.*folded/);
  // Ordering the complete strip downhill or from the opposite shoulder is valid.
  const ordered=[rows[0],rows[2],rows[1],rows[3],rows[4]];
  for (const strip of [ordered.toReversed(),ordered.map(row=>row.toReversed())])
    assert.ok(hillsideSupport({...input,strips:[strip]},review).passes);
});

test("a vertical triangle cannot supply a pavement footprint",()=>{
  const rows=[[[0,0,0],[1,0,0]],[[2,.1,0],[2,.1,1]]];
  assert.throws(()=>hillsideSupport({...fixture,strips:[rows]},review),/strip 0 row 0 column 0.*collapsed/);
});

test("a skewed pavement row checks the ridge at its own station between the wheels",()=>{
  const input=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-skew.json",import.meta.url)));
  for (const [alignment,station] of [[input.centerXZ,2.5],[input.centerXZ.toReversed(),7.5]]) {
    const {vehicles}=hillsideSupport({...input,centerXZ:alignment},review);
    assert.deepEqual(vehicles.map(v=>v.passes),[false,true]);
    for (const [i,v] of vehicles.entries()) {
      assert.ok(v.tracks.every(t=>t.passes));
      assert.ok(Math.abs(v.transverse.worst.stationM-station)<1e-6);
      assert.ok(Math.abs(v.transverse.worst.point[2]-.35)<1e-6);
      assert.ok(Math.abs(v.transverse.worst.marginM-[-.02,.18][i])<1e-6);
    }
  }
});

test("a skewed mesh edge lowering one tire exposes an axle obstruction between surveyed rows",()=>{
  const input=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-tire-edge.json",import.meta.url)));
  for (const reverse of [false,true]) {
    const centerXZ=reverse ? input.centerXZ.toReversed() : input.centerXZ;
    const {vehicles}=hillsideSupport({...input,centerXZ},review);
    assert.deepEqual(vehicles.map(v=>v.passes),[false,true]);
    for (const [i,vehicle] of vehicles.entries()) {
      assert.ok(vehicle.tracks.every(t=>t.passes));
      const {worst}=vehicle.transverse;
      const x=[23/6,35/12][i];
      assert.ok(Math.abs(worst.stationM-(reverse ? 10-x : x))<1e-6);
      assert.ok(Math.abs(worst.point[0]-x)<1e-6);
      assert.ok(Math.abs(worst.marginM-[-.0386666667,.1266666667][i])<1e-6);
    }
  }
});

test("an interior survey gap between supported axle sections remains unknown",()=>{
  const input=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-interior-gap.json",import.meta.url)));
  for (const reverse of [false,true]) {
    const centerXZ=reverse ? input.centerXZ.toReversed() : input.centerXZ;
    const report=hillsideSupport({...input,centerXZ},review);
    for (const v of report.vehicles) {
      assert.ok(v.tracks.every(t=>t.passes));
      assert.equal(v.passes,false);
      assert.equal(v.transverse.evidence.issue,"coverage-gap");
      const station=v.transverse.stationM;
      assert.ok(Math.abs((reverse ? 10-station : station)-2.0625)<1e-5);
      const missingM=v.transverse.evidence.gaps.reduce((sum,gap)=>sum+gap.lengthM,0);
      assert.ok(Math.abs(missingM-.375)<1e-5);
    }
    const filled=structuredClone(input);
    filled.strips[3][0]=filled.strips[2][1];
    assert.ok(hillsideSupport({...filled,centerXZ},review).passes);
  }
});

test("a changing crossfall can exhaust clearance between mesh events",()=>{
  const input=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-changing-crossfall.json",import.meta.url)));
  for (const reverse of [false,true]) {
    const centerXZ=reverse ? input.centerXZ.toReversed() : input.centerXZ;
    const report=hillsideSupport({...input,centerXZ},review);
    assert.deepEqual(report.vehicles.map(v=>v.passes),[false,true]);
    for (const [i,v] of report.vehicles.entries()) {
      assert.ok(v.tracks.every(t=>t.passes));
      const {stationM,marginM,point}=v.transverse.worst;
      const x=i===0 ? 5 : 35/6;
      assert.ok(Math.abs(point[0]-x)<1e-6);
      assert.ok(Math.abs(stationM-(reverse ? 10-x : x))<1e-6);
      assert.ok(Math.abs(marginM-[-.002,.188933333333333][i])<1e-6);
    }
  }
  for (const row of input.strips[0]) for (const p of row) p[1]=.02*p[0]+.04*p[2];
  assert.ok(hillsideSupport(input,review).passes);
});

test("four-wheel support reveals a combined crest and crown under the midbody",()=>{
  const input=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-crest-crown.json",import.meta.url)));
  for (const centerXZ of [input.centerXZ, [[10,0],[5,0],[0,0]]]) {
    const {vehicles}=hillsideSupport({...input,centerXZ},review);
    for (const [i,v] of vehicles.entries()) {
      assert.ok(v.transverse.worst.marginM>0);
      assert.equal(v.passes,i===1);
      const witness=v.transverse.midbodyWorst;
      assert.ok(Math.abs(witness.stationM-5)<1e-6);
      assert.ok(Math.abs(witness.marginM-[-.02,.18][i])<1e-6);
    }
  }
});

test("passing tire tracks on short bends require a supported four-wheel pose",()=>{
  const input=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-short-tangents.json",import.meta.url)));
  for (const centerXZ of [input.centerXZ,input.centerXZ.toReversed()]) {
    const report=hillsideSupport({...input,centerXZ},review);
    assert.equal(report.passes,false);
    for (const vehicle of report.vehicles) {
      assert.ok(vehicle.tracks.every(t=>t.passes));
      assert.equal(vehicle.transverse.midbodyWorst,null);
      assert.equal(vehicle.transverse.evidence.issue,"short-straight-run");
      assert.ok(Math.abs(vehicle.transverse.evidence.longestStraightM-Math.hypot(2,.15))<1e-9);
    }
  }
  // This single planar face admits exactly one truck pose on the 6 m run.
  for (const centerXZ of [[[2.25,0],[4,0],[8.25,0]],[[8.25,0],[4,0],[2.25,0]]]) {
    const report=hillsideSupport({...input,centerXZ},review);
    assert.equal(report.passes,true);
    assert.ok(Math.abs(report.vehicles[1].transverse.midbodyWorst.stationM-3)<1e-9);
  }
});

test("an axle in a dip reduces midbody clearance between pavement rows",()=>{
  const input=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-axle-dip.json",import.meta.url)));
  for (const centerXZ of [input.centerXZ, [[12,0],[6.5,0],[0,0]]]) {
    const [car,truck]=hillsideSupport({...input,centerXZ},review).vehicles;
    assert.ok(car.tracks.every(track=>track.passes));
    assert.ok(car.transverse.worst.marginM>0);
    assert.equal(car.passes,false);
    assert.equal(truck.passes,true);
    for (const [vehicle,halfBase,margin] of [[car,1.3,-.001],[truck,3,.199]]) {
      const witness=vehicle.transverse.midbodyWorst;
      assert.ok(Math.abs(Math.abs(witness.point[0]-6)-halfBase)<1e-5);
      assert.ok(Math.abs(witness.marginM-margin)<1e-6);
    }
  }
});

test("a supported truck pose on one tangent cannot certify the next short tangent",()=>{
  const input=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-mixed-tangents.json",import.meta.url)));
  for (const reverse of [false,true]) {
    const centerXZ=reverse ? [...input.centerXZ].reverse() : input.centerXZ;
    const [car,truck]=hillsideSupport({...input,centerXZ},review).vehicles;
    assert.equal(car.passes,true);
    assert.ok(truck.tracks.every(track=>track.passes));
    assert.ok(truck.transverse.midbodyWorst.marginM>0);
    assert.equal(truck.passes,false);
    const {issue,fromM,toM}=truck.transverse.evidence;
    assert.equal(issue,"short-straight-run");
    assert.equal(fromM,reverse ? 0 : 6);
    assert.ok(Math.abs(toM-fromM-Math.hypot(3,.3))<1e-9);
  }
});

test("a ridge between the midpoint and an axle intersects the low chassis on a two-percent grade",()=>{
  const input=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-offset-crest.json",import.meta.url)));
  for (const reverse of [false,true]) {
    // The ridge and the pose midpoint belong to different survey segments.
    const centerXZ=[[0,0],[5.6,0],[10,0]];
    const [car,truck]=hillsideSupport({...input,centerXZ:reverse ? centerXZ.reverse() : centerXZ},review).vehicles;
    assert.ok(car.tracks.every(t=>t.passes));
    assert.ok(car.transverse.midbodyWorst.marginM>0);
    assert.equal(car.passes,false);
    const witness=car.transverse.longitudinalWorst;
    assert.ok(Math.abs(witness.point[0]-5.9)<1e-6);
    assert.ok(Math.abs(witness.marginM+.030)<1e-6);
    assert.ok(Math.abs(witness.aheadOfMidpointM-(reverse ? -.6 : .6))<1e-6);
    assert.equal(truck.passes,true);
    assert.ok(Math.abs(truck.transverse.longitudinalWorst.marginM-.17583333)<1e-6);
  }
});

test("a ridge off both chassis centerlines can enter the wheel rectangle",()=>{
  const input=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-off-center-crest.json",import.meta.url)));
  for (const centerXZ of [input.centerXZ,input.centerXZ.toReversed()]) {
    const [car,truck]=hillsideSupport({...input,centerXZ},review).vehicles;
    assert.ok(car.transverse.longitudinalWorst.marginM>0 && car.transverse.midbodyWorst.marginM>0);
    assert.equal(car.passes,false);
    const hit=car.transverse.vertexWorst;
    assert.ok(Math.abs(hit.marginM+.03)<1e-6);
    assert.ok(Math.abs(hit.point[2]-.35)<1e-6);
    const sign=Math.sign(centerXZ[1][0]-centerXZ[0][0]);
    for (const [vehicle,base,width] of [[car,2.6,1.6],[truck,6,2]]) {
      const {stationM,wheelSupport}=vehicle.transverse.vertexWorst;
      const midX=centerXZ[0][0]+sign*stationM;
      for (const [axle,offset] of [["rear",-base/2],["front",base/2]]) {
        const points=wheelSupport[axle];
        assert.equal(points.length,2);
        for (const [i,[x,y,z]] of points.entries()) {
          assert.ok(Math.abs(x-midX-sign*offset)<1e-6);
          assert.ok(Math.abs(z-sign*(i-.5)*width)<1e-6);
          const dip=Math.max(0,1-Math.abs(x-4)/.5,1-Math.abs(x-6.6)/.5);
          assert.ok(Math.abs(y-(.02*x-.05*dip))<1e-6);
        }
      }
    }
    assert.equal(truck.passes,true);
  }
});

test("survey reports retain the observation epoch and reuse reference supplied at intake",()=>{
  // Synthetic stand-in for an intake record. No Via Capri observations are used.
  const input={...fixture,basis:"survey",maxColumnSpacingM:2,
    observationEpoch:"2020 field season (test record)",reuseReference:"test source record, section 2"};
  for (const field of ["observationEpoch","reuseReference"]) {
    for (const value of [undefined,"   "])
      assert.throws(()=>hillsideSupport({...input,[field]:value},review),/epoch and reuse reference/);
  }
  const report=hillsideSupport(input,review);
  assert.equal(report.observationEpoch,input.observationEpoch);
  assert.equal(report.reuseReference,input.reuseReference);
  assert.deepEqual(report.vehicles.map(v=>v.passes),[true,true]);
});

test("a hillside strip may close at a shared edge but cannot retrace a pavement face",()=>{
  // A square survey ribbon with mitered corners on a synthetic 2% plane.
  // Every triangle keeps its winding even after the extra lap begins.
  const corners=[[0,0,-1,-1],[20,0,1,-1],[20,20,1,1],[0,20,-1,1]];
  const rows=corners.map(([x,z,dx,dz])=>[-2,0,2].map(offset=>{
    const east=x+dx*offset;
    return [east,.02*east,z+dz*offset];
  }));
  const loop=[...rows,rows[0]];
  const input={...fixture,centerXZ:[[4,0],[16,0]],maxRowSpacingM:24,strips:[loop]};
  assert.equal(hillsideSupport(input,review).passes,true);
  assert.throws(()=>hillsideSupport({...input,strips:[[...loop,rows[1]]]},review),
    /strip 0.*spans 0 and 4.*overlap/i);

  // The same mesh can arrive with station and cross-section axes exchanged.
  // The duplicated cells then lie inside a single row span.
  const transpose=grid=>grid[0].map((_,j)=>grid.map(row=>row[j]));
  assert.equal(hillsideSupport({...input,strips:[transpose(loop)]},review).passes,true);
  assert.throws(()=>hillsideSupport({...input,strips:[transpose([...loop,rows[1]])]},review),
    /strip 0.*overlap/i);
});

test("limiting wheel support heights can be reproduced from the original survey strip faces",()=>{
  const input=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-off-center-crest.json",import.meta.url)));
  const [rows]=input.strips;
  const strips=[rows.slice(0,5),rows.slice(4)];
  for (const centerXZ of [input.centerXZ,input.centerXZ.toReversed()]) {
    for (const vehicle of hillsideSupport({...input,centerXZ,strips},review).vehicles) {
      const {wheelSupport,wheelFaces}=vehicle.transverse.vertexWorst;
      for (const axle of ["rear","front"]) {
        for (const [i,[x,y,z]] of wheelSupport[axle].entries()) {
          const {tileId,row,pavementColumn:col,faceIndex}=wheelFaces[axle][i];
          const grid=strips[["support-0","support-1"].indexOf(tileId)];
          const cell=row*(grid[0].length-1)+col;
          assert.equal(Math.floor(faceIndex/2),cell);
          const a=grid[row][col], b=grid[row+1][col], c=grid[row][col+1], d=grid[row+1][col+1];
          const [p,q,r]=faceIndex%2===0 ? [a,b,c] : [c,b,d];
          const det=(q[0]-p[0])*(r[2]-p[2])-(r[0]-p[0])*(q[2]-p[2]);
          const u=((x-p[0])*(r[2]-p[2])-(z-p[2])*(r[0]-p[0]))/det;
          const v=((z-p[2])*(q[0]-p[0])-(x-p[0])*(q[2]-p[2]))/det;
          assert.ok(Math.min(u,v,1-u-v)>-1e-6);
          assert.ok(Math.abs(y-((1-u-v)*p[1]+u*q[1]+v*r[1]))<1e-6);
        }
      }
    }
  }
});
