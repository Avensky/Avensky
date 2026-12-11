import assert from "node:assert/strict";
import test from "node:test";
import {terrainPatch} from "../src/worldBuilder/document/terrainGrid.ts";
import {collisionTrackReader} from "../src/worldBuilder/generation/mountain/collisionTrack.ts";
import {reviewSculptTracks} from "../src/worldBuilder/generation/mountain/vehicleReview.ts";

function tile(xs, height=()=>0) {
  const rows=xs.map(x=>[3,1,-1,-3].map(z=>[x,height(x,z),z]));
  return {proposed:terrainPatch("fixture","Synthetic pavement",rows,"#888888"),pavementColumn:1};
}
const line=(x,z=0)=>[x,99,z];
const read=tiles=>collisionTrackReader(tiles)([line(0),line(10)]);

test("reads the normalized pavement diagonal and preserves interior crests",()=>{
  const result=read([tile([0,10],(x,z)=>x===0 && z>0 ? 2 : 0)]);
  assert.equal(result.path.length,3);
  assert.deepEqual(result.path.map(p=>p[0]),[0,5,10]);
  assert.deepEqual(result.path.map(p=>p[1]),[1,0,0]);
  const crest=read([tile([0,3,10],x=>x===3 ? 1 : 0)]);
  assert.ok(crest.path.some(([x,y])=>Math.abs(x-3)<1e-6 && y===1));
});

test("accepts a continuous shared row but rejects a hole and a second level",()=>{
  const joined=read([tile([0,4]),tile([4,10])]);
  assert.equal(joined.path.filter(p=>p[0]===4).length,1);
  const hole=read([tile([0,4]),tile([4.1,10])]);
  assert.equal(hole.issue,"coverage-gap");
  assert.ok(Math.abs(hole.gaps[0].lengthM-.1)<1e-6);
  const overlap=read([tile([0,10]),tile([4,6],()=>1)]);
  assert.equal(overlap.issue,"conflicting-surfaces");
  assert.ok(overlap.witness.upper.y>overlap.witness.lower.y);
});

test("a submillimetre face interval is unresolved for the shared crest solver",()=>{
  const result=read([tile([0,.0008,10])]);
  assert.equal(result.issue,"short-interval");
  assert.ok(result.fromM>=0 && result.toM<.001 && result.lengthM>0);
  assert.ok(Math.abs(result.toM-result.fromM-result.lengthM)<1e-12);
});

test("a truck on the shoulder fails even when the low car fits the pavement",()=>{
  const probes=[{id:"car",wheelbaseM:2.6,trackWidthM:1.6,clearanceM:.1},
    {id:"truck",wheelbaseM:6,trackWidthM:2.4,clearanceM:.3}];
  const review={pathProfile:()=>({maxGrade:0}),crestIntrusion:()=>({stationM:0,intrusionM:0})};
  const result=reviewSculptTracks({path:[line(0),line(10)],banks:[0,0]},[tile([0,10])],probes,.16,review);
  assert.equal(result.passes,false);
  assert.equal(result.vehicles[0].passes,true);
  assert.deepEqual(result.vehicles[1].tracks.map(side=>side.issue),["coverage-gap","coverage-gap"]);
});

test("locates excessive grade in wheel-path metres on final triangles across a split",()=>{
  const profile={path:[line(0),line(10)],banks:[0,0]};
  const height=x=>x<=4?0:(x-4)*.2;
  const review={pathProfile:path=>({maxGrade:Math.max(...path.slice(1).map((b,i)=>
    Math.abs(b[1]-path[i][1])/Math.hypot(b[0]-path[i][0],b[2]-path[i][2])))}),
    crestIntrusion:()=>({stationM:0,intrusionM:0})};
  for (const tiles of [[tile([0,4,10],height)],[tile([0,4],height),tile([4,10],height)]]) {
    const result=reviewSculptTracks(profile,tiles,[{id:"truck",wheelbaseM:6,trackWidthM:1.8,clearanceM:.3}],.15,review);
    for (const side of result.vehicles[0].tracks) {
      const peak=side.failingGradeInterval;
      assert.equal(side.passes,false);
      assert.ok(Math.abs(peak.grade-.2)<1e-6);
      assert.equal(peak.grade,side.grade);
      assert.ok(peak.fromM>=4-1e-6 && peak.toM<=10+1e-6 && peak.fromM<peak.toM);
      assert.ok(Math.abs(peak.fromM-peak.from[0])<1e-6 && Math.abs(peak.toM-peak.to[0])<1e-6);
    }
  }
});

test("a short-interval witness identifies the original pavement face in the second tile",()=>{
  const result=read([tile([0,4]),tile([4,4.0008,10])]);
  assert.equal(result.issue,"short-interval");
  // Both tiles share the fixture ID. The first pavement triangle is face
  // two of the original 4-column grid, after the left shoulder cell.
  assert.deepEqual(result.faces,[{tileIndex:1,tileId:"fixture",row:0,pavementColumn:1,faceIndex:2}]);
});

test("emitted wheel rows retain the bank, pavement side and a real tile gap",async()=>{
  const {emittedRowTrack}=await import("../src/worldBuilder/generation/mountain/rowTrack.ts");
  const tiles=[tile([0,4],(_,z)=>z),tile([4.1,10],(_,z)=>z)];
  for (const offset of [-.8,0,.8]) {
    const paths=tiles.map(t=>emittedRowTrack(t,1,offset));
    for (const path of paths) for (const [,y,z] of path) {
      assert.ok(Math.abs(z-offset)<.00001 && Math.abs(y-offset)<.00001);
    }
    const result=collisionTrackReader(tiles)(paths.flat());
    assert.equal(result.issue,"coverage-gap");
    assert.ok(Math.abs(result.gaps[0].lengthM-.1)<.00001);
  }
  assert.throws(()=>emittedRowTrack(tiles[0],1,1.01),/offset/);
});
