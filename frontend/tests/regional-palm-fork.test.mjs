import assert from "node:assert/strict";
import test from "node:test";
import west from "../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import medians from "../../avenlab-server/src/world/palmMedians.json" with {type:"json"};
import nativeTurns from "../../avenlab-server/tests/fixtures/palm-turns.json" with {type:"json"};
import { samplePalm } from "../src/world/palmAvenue.ts";
import { palmStops } from "../src/world/palmStops.ts";
import { onPalmWest,palmWest } from "../src/world/palmWest.ts";
import { westSection } from "../src/world/palmWestSurface.ts";
import { roadSigns } from "../src/world/roadSigns.ts";
import { palmFork,forkApproach } from "../src/worldBuilder/roads/palmFork.ts";
import { palmTurns } from "../src/worldBuilder/roads/palmTurns.ts";
import { palmNinth } from "../src/worldBuilder/roads/streetSection.ts";

const profile=x=>forkApproach(westSection(x));

test("Ninth drops its curb lane into the stop and the two through lanes release space for the Beach turn",()=>{
  const [delaware,eighth,ninth]=west.junctions;
  assert.deepEqual([delaware.name,eighth.name,ninth.name],["Delaware","8th","9th"]);
  assert.equal(ninth.x,palmNinth.crossing);
  assert.equal(profile(ninth.x).curb.move,"merge");
  for(const route of Object.values(palmStops)) {
    const {x,z}=route.west.find(stop=>stop.name==="9th");
    const {curb,lanes}=profile(x);
    assert.equal(curb.move,"stop");
    assert.ok(Math.abs(curb.center-z)<.001);
    assert.ok(Math.abs(lanes[0].center-z-3.55)<.001);
  }
  assert.equal(profile(eighth.x).curb,undefined);
  let previous=0;
  for(let x=ninth.x;x>palmNinth.full;x--) {
    const {lanes,outer,split}=profile(x);
    assert.deepEqual(lanes.map(l=>l.move),["palm","palm"]);
    assert.ok(lanes.every(l=>Math.abs(l.width-3.55)<.001));
    const [,,c,n]=westSection(x);
    const offset=c-outer;
    assert.ok(offset>=previous-.001 && (x===ninth.x || offset-previous<.07));
    assert.ok(outer-n>=3.649 && c-split>=3.299);
    previous=offset;
  }
  assert.ok(Math.abs(previous-13.95)<.01);
});

test("The right from Ninth joins the first through lane clear of a stopped bus",()=>{
  const {route}=palmTurns().find(t=>t.name==="9th" && t.from==="north" && t.to==="west");
  const native=nativeTurns["9th/north/west/1"];
  const {x,z}=palmStops.bus.west.find(stop=>stop.name==="9th");
  for(const path of [route,native]) {
    const [end,,lane]=path.at(-1);
    assert.equal(end,x);
    assert.ok(Math.abs(lane-profile(x).lanes[0].center)<.4);
    assert.ok(lane-z>3);
  }
});

test("Delaware separates two throughs, two Beach turns and a channelized curb exit",()=>{
  assert.deepEqual(profile(palmNinth.full).lanes.map(l=>l.move),["strand","strand","beach"]);
  for(let x=palmFork.taper-1;x>palmFork.full;x--)
    assert.equal(profile(x).lanes.length,3,"no fourth lane in the taper");
  for(let x=palmFork.full;x>=palmFork.opening[1];x-=.5) {
    const {lanes,outer,yellow,curb}=profile(x);
    assert.deepEqual(lanes.map(l=>l.move),["strand","strand","beach","beach"]);
    assert.ok(lanes.every(l=>l.width>=3.29 && l.width<3.56));
    assert.ok(Math.abs(outer-(westSection(x)[3]+3.65))<.001);
    assert.ok(Math.abs(yellow-outer-lanes.reduce((w,l)=>w+l.width,0))<.001);
    if(x>=palmFork.right.exit) {
      assert.equal(curb.move,"right");
      assert.ok(Math.abs(curb.width-3.65)<.001);
      assert.ok(Math.abs(curb.center+curb.width/2-outer)<.001);
    } else assert.equal(curb,undefined);
  }
  assert.deepEqual(profile(4268).lanes.map(l=>l.move),["strand","strand"]);
});

test("Both paired guide boards, both arrow rows and the receiving divider follow the graded deck",t=>{
  const layers=palmWest();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const boards=roadSigns(layers).filter(s=>s.kind==="guide");
  assert.deepEqual(boards.map(b=>[b.text,b.arrows]),[["SILVER STRAND",2],["BEACH",2]]);
  const {lanes}=profile(palmFork.gantry);
  let i=0;
  for(const {position:[x,,z],yaw,width} of boards) {
    assert.ok(Math.abs(x-palmFork.gantry)<.2);
    assert.equal(yaw,Math.PI/2);
    for(const side of [-1,1]) assert.ok(Math.abs(z+side*width/4-lanes[i++].center)<.06);
  }
  const white=layers.find(l=>l.layer===3).geometry.attributes.position;
  function painted(x,y,z) {
    for(let j=0;j<white.count;j++)
      if(Math.hypot(white.getX(j)-x,white.getY(j)-y,white.getZ(j)-z)<.002) return true;
    return false;
  }
  for(const mark of palmFork.arrows) for(let k=0;k<4;k++) {
    const x=mark-(k<2?2.45:.92);
    const z=profile(x).lanes[k].center+(k<2?0:1.49);
    const [,y,c,,,,,fall]=westSection(x);
    assert.ok(painted(x,y-Math.abs(z-c)*fall+.052,z),"westbound arrow tip at "+x+","+z);
  }
  for(const [x,offset] of [[palmNinth.merge+4-2.45,.4*2.45],[palmFork.right.arrow-.92,-1.49]]) {
    const z=profile(x).curb.center+offset;
    const [,y,c,,,,,fall]=westSection(x);
    assert.ok(painted(x,y-Math.abs(z-c)*fall+.052,z),"curb arrow tip at "+x);
  }
  for(let x=4200;x<=4260;x+=10) {
    const [,y,n,h,s]=samplePalm(west.beach,x);
    assert.ok(painted(x,(y+h)/2+.046,(n+s)/2+.07));
  }
});

test("Two separate wheel tracks can turn across the opening and clear the gore on existing pavement",()=>{
  // The saved single route enters at the inner left and ends in the middle
  // of the one-way deck. Shift the pair progressively to straddle that guide.
  const guide=west.routes.beach.toReversed();
  function center(x,side) {
    if(x>=4330) return profile(x).lanes[side<0?2:3].center;
    const t=Math.min(1,(4330-x)/32);
    return samplePalm(guide,x)[2]+1.65*(side-1+t*t*(3-2*t));
  }
  for(let x=4366;x>=4207;x-=.5) for(const side of [-1,1]) {
    const z=center(x,side),angle=Math.atan(center(x+.25,side)*2-center(x-.25,side)*2);
    const cos=Math.cos(angle),sin=Math.sin(angle);
    for(const a of [-1.3,1.3]) for(const b of [-.82,.82]) {
      const u=x+a*cos-b*sin,v=z+a*sin+b*cos;
      assert.ok(onPalmWest(u,v),"wheel outside pavement at "+u+","+v);
      for(const bed of medians.beds) if(u>=bed[0][0] && u<=bed.at(-1)[0]) {
        const [,,north,,south]=samplePalm(bed,u);
        assert.ok(v<north || v>south,"wheel on median at "+u+","+v);
      }
    }
  }
});
