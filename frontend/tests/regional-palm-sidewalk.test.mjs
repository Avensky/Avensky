import assert from "node:assert/strict";
import test from "node:test";
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with { type:"json" };
import loop from "../../avenlab-server/src/world/palmLoop.json" with { type:"json" };
import walks from "../../avenlab-server/src/world/palmWalks.json" with { type:"json" };
import west from "../../avenlab-server/src/world/palmWest.json" with { type:"json" };
import { buildPalmWalks } from "../src/worldBuilder/roads/palmWalks.ts";
import { palmLampSites, samplePalm } from "../src/world/palmAvenue.ts";
import { palmGarden } from "../src/world/palmGarden.ts";
import { palmLoop } from "../src/world/palmLoop.ts";
import { plantPlacements } from "../src/world/palmPlacements.ts";
import { fitLotExit, palmExits, reserveExit } from "../src/worldBuilder/roads/lotExit.ts";
import { palmParkingBays, palmWest } from "../src/world/palmWest.ts";
import { elevation } from "../src/world/palmNorthGarden.ts";
import { palmSidewalk } from "../src/world/palmSidewalk.ts";
import { palmSection } from "../src/worldBuilder/roads/streetSection.ts";
import { palmStops } from "../src/world/palmStops.ts";
import { walkEarth, westSection } from "../src/world/palmWestSurface.ts";

function at(x) {
  return walks.rows.filter(r=>x>=r[0][0] && x<=r.at(-1)[0]).map(r=>samplePalm(r,x));
}

test("Both sidewalk profiles regenerate between the Rainbow, beach and I-5 seams",()=>{
  assert.deepEqual(buildPalmWalks(west,crossing,loop),walks);
  assert.deepEqual(at(4199),[[4199,6.17,14652.3,14654.45]]);
  assert.deepEqual(at(4215.635).at(-1),[4215.635,6.1691,14570.582,14572.732]);
  assert.deepEqual(at(7075),[[7075,11.73,14645.35,14647.5]]);
  for(const run of walks.rows) for(let i=0;i<run.length;i++) {
    const [x,y,n,s]=run[i];
    assert.ok(Math.fround(s)>Math.fround(n));
    if(i) {
      const [u,h]=run[i-1];
      assert.ok(Math.fround(x)>Math.fround(u));
      assert.ok(Math.abs(y-h)/(x-u)<.105,"abrupt grade at "+x);
    }
    assert.ok(Math.abs(walkEarth(x,99,(n+s)/2)-(y-.35))<.0001);
    assert.equal(walkEarth(x,-5,(n+s)/2),-5);
  }
  assert.equal(walkEarth(7075,25,14659),25);
});

test("Only actual street openings interrupt the walk and bus stops retain the full width",()=>{
  for(let x=4199;x<7159;x+=.5) {
    const mouth=west.junctions.find(j=>Math.abs(j.x-x)<j.half);
    const south=x<=6497 && !mouth?.south;
    const north=x>=4215.635 && x<=7158.325 && !mouth?.north &&
      !(x>6924.45 && x<6934) && !(x>6997 && x<7010.6);
    const rows=at(x);
    // The straight strip hands off to one curved landing on each side
    // of the mouth. Never count a closed leg or double-cover the joint.
    const arcs=walks.corners.filter(({origin,arc})=>
      x!==arc[0][0] && (x-origin[0])*(x-arc[0][0])<=0);
    const turnsNorth=arcs.some(({origin})=>origin[2]<westSection(x)[2]);
    const turnsSouth=arcs.some(({origin})=>origin[2]>westSection(x)[2]);
    assert.equal(rows.length+arcs.length,Number(north)+Number(south),"missing or extra pavement at "+x);
    if(north && !turnsNorth && (x<6985 || x>=7015.635)) {
      const edge=x<=6515?westSection(x)[3]:samplePalm(crossing.stations,x)[3];
      const [,,n,s]=rows.at(-1);
      assert.ok(Math.abs(s-edge)<.001 && Math.abs(s-n-2.15)<.001);
    }
    if(south && !turnsSouth) {
      const edge=x<4317?samplePalm(west.beach,x)[4]:westSection(x)[4];
      const [,,n,s]=rows[0];
      assert.ok(Math.abs(n-edge)<.001 && Math.abs(s-n-2.15)<.001);
    }
  }
  for(const stop of [...palmStops.bus.west,...palmStops.bus.east]) {
    for(let x=stop.x-9;x<=stop.x+9;x++) {
      const [,h,c,n,s,,,slope]=westSection(x),z=stop.direction<0?n:s;
      const [,y]=at(x)[stop.direction<0?1:0];
      assert.ok(Math.abs(y-(h-Math.abs(c-z)*slope+.13))<.002);
    }
  }
});

test("Paint follows the side streets and the loop and the concrete matches native support",t=>{
  const layers=palmSidewalk();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const base=layers.find(m=>m.layer===7).geometry.getAttribute("position");
  const paint=layers.find(m=>m.layer===3).geometry.getAttribute("position");
  let i=0;
  for(const run of walks.rows) for(let j=1;j<run.length;j++) {
    const [x,h,n,s]=run[j-1],[u,y,l,r]=run[j];
    for(const p of [[x,h,n],[x,h,s],[u,y,r],[x,h,n],[u,y,r],[u,y,l]]) {
      assert.deepEqual([base.getX(i),base.getY(i),base.getZ(i)],p.map(Math.fround));
      i++;
    }
    i+=12; // Two vertical skirts, outside the contact mesh.
  }
  const asphalt=layers.find(m=>m.layer===2).geometry.getAttribute("position");
  let j=0;
  for(const {origin,arc,seam} of walks.corners) {
    for(let k=1;k<arc.length;k++) {
      const a=arc[k-1].slice(0,3),b=arc[k].slice(0,3),c=arc[k-1].slice(3),d=arc[k].slice(3);
      const up=(a[2]-origin[2])*(b[0]-origin[0])>(a[0]-origin[0])*(b[2]-origin[2]);
      for(const p of (up?[a,c,d,a,d,b]:[a,b,d,a,d,c])) {
        assert.deepEqual([base.getX(i),base.getY(i),base.getZ(i)],p.map(Math.fround));
        i++;
      }
      const hinge=k===1 && seam ? seam : origin;
      const apron=up?[hinge,a,b]:[hinge,b,a];
      if(hinge!==origin) apron.unshift(origin,hinge,b);
      for(const p of apron) {
        assert.deepEqual([asphalt.getX(j),asphalt.getY(j),asphalt.getZ(j)],p.map(Math.fround));
        j++;
      }
      i+=6; // outer face, below the contact mesh
    }
    i+=6; // end of the side-street landing
  }
  for(const lot of walks.lots) for(const face of lot.deck) for(const p of face) {
    assert.deepEqual([asphalt.getX(j),asphalt.getY(j),asphalt.getZ(j)],p.map(Math.fround));
    j++;
  }
  assert.equal(j,asphalt.count);
  assert.equal(i,base.count);
  // Float32 world positions must preserve the triangle winding and grade
  // even at the tight Saturn seam. Only skirts may be vertical.
  for(const pos of [asphalt,base]) for(let k=0;k<pos.count;k+=3) {
    const delta=(d)=>[pos.getX(k+d)-pos.getX(k),pos.getY(k+d)-pos.getY(k),pos.getZ(k+d)-pos.getZ(k)];
    const [x,y,z]=delta(1),[u,h,v]=delta(2);
    const up=z*u-x*v;
    if(pos===base && up===0) continue;
    assert.ok(up>0,"inverted or degenerate road surface at "+pos.getX(k));
    assert.ok(Math.hypot(y*v-h*z,x*h-y*u)/up<.105,"steep surface at "+pos.getX(k));
  }
  for(i=0;i<paint.count;i++) {
    const x=paint.getX(i),y=paint.getY(i),z=paint.getZ(i);
    const mesh=x>6900?loop.deck:west.deck;
    assert.ok(Math.abs(y-elevation(mesh,x,z)-.038)<.001,"floating crossing at "+x);
  }
  for(let x=6985;x<7016;x+=.25) {
    const edge=samplePalm(crossing.stations,x)[3];
    for(let z=edge-2.1;z<edge;z+=.2)
      assert.ok(at(x).some(([,,n,s])=>z>=n && z<=s) || Number.isFinite(elevation(loop.deck,x,z)));
  }
});

test("Westbound bike striping reaches the bus approach and planted verges leave the walk clear",t=>{
  const road=palmWest(),layers=[...road,...palmGarden(),...palmLoop()];
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const paint=road.find(m=>m.layer===3).geometry.getAttribute("position");
  const [x,,n,s]=walks.rows.find(r=>r[0][0]===4215.635)[0];
  const seam=[];
  for(let i=0;i<paint.count;i++)
    if(Math.abs(paint.getX(i)-x)<.001) seam.push(paint.getZ(i));
  assert.ok(Math.abs(s-n-2.15)<.001);
  for(const edge of [.42,3.1,3.65])
    assert.ok(seam.some(z=>Math.abs(z-(s+edge))<.08));
  for(const {x,y,z,kind,radius} of plantPlacements(layers)) {
    // Keep the trunk clear. A high tree canopy can shade the path.
    const r=(kind==="tree" || kind==="palm") ? .4 : radius;
    for(const [,h,n,s] of at(x)) if(y+1>h)
      assert.ok(z+r<=n || z-r>=s,kind+" blocks the walk at "+x);
  }
});

test("Curved returns are tangent to both road edges and leave every side street open",()=>{
  const ends=walks.rows.flatMap(run=>[run[0],run.at(-1)]);
  const seen=new Set();
  let full=0;
  for(const {origin,arc} of walks.corners) {
    const [x,,z]=origin;
    const north=z<westSection(x)[2];
    const j=west.junctions.find(j=>Math.abs(j.x-x)===j.half);
    assert.ok(j && (north?j.north:j.south));
    assert.ok(!seen.has(x+":"+north));
    seen.add(x+":"+north);
    const [u,h,v,bx,by,bz]=arc[0];
    assert.equal(bx,u);
    assert.equal(by,h);
    assert.ok(ends.some(([a,b,n,s])=>u===a && h===b && Math.min(v,bz)===n && Math.max(v,bz)===s));
    const [p,q,r]=arc.at(-1);
    assert.ok(Math.abs(elevation(west.deck,p,r)-q)<.001);
    // Equal tangent lengths. The circle center is on the normal to
    // Palm at the first station, toward the side street.
    const run=Math.hypot(u-x,v-z);
    assert.ok(Math.abs(Math.hypot(p-x,r-z)-run)<.001);
    const nx=(z-v)/run*Math.sign((u-x)*(r-z)),nz=(u-x)/run*Math.sign((u-x)*(r-z));
    const radius=((p-u)**2+(r-v)**2)/(2*((p-u)*nx+(r-v)*nz));
    if(Math.abs(radius-4.2672)<.001) full++;
    else assert.ok((x===4312 || x===6515) && radius>2.15 && radius<4.2672);
    for(const [a,b,c,d,e,f] of arc) {
      assert.ok(Math.abs(Math.hypot(a-u-radius*nx,c-v-radius*nz)-radius)<.001);
      assert.ok(Math.hypot(a-d,c-f)>1.94);
      assert.ok(walkEarth((a+d)/2,99,(c+f)/2)<Math.max(b,e)-.3);
    }
  }
  assert.equal(full,45);
  for(const j of west.junctions) for(const north of [false,true]) for(const d of [-1,1]) {
    const x=j.x+j.half*d;
    assert.equal(seen.has(x+":"+north),Boolean(north?j.north:j.south) && (north || x<6515));
  }
});

test("Car wash flares leave a flush walk and a clear westbound bike crossing",t=>{
  const exit=palmExits[0], [a,b]=reserveExit(exit);
  const road=palmWest();
  t.after(()=>road.forEach(({geometry})=>geometry.dispose()));
  assert.ok(!palmParkingBays().some(p=>p.start<b && p.end>a));
  assert.ok(!palmLampSites(road).some(p=>p.x>a && p.x<b && p.z<westSection(p.x)[2]));
  for(const p of plantPlacements(road))
    if(p.z<westSection(p.x)[2])assert.ok(p.x+p.radius<=a || p.x-p.radius>=b);
  const bike=road.find(m=>m.layer===18).geometry.attributes.position;
  assert.ok(Array.from({length:bike.count},(_,i)=>i).some(i=>
    Math.abs(bike.getX(i)-exit.x)<5 && bike.getZ(i)<westSection(exit.x)[2]-13));
  const {curbs,deck}=walks.lots[0];
  assert.ok(curbs.length>=16 && deck.length>30);
  for(let x=exit.x-5.75;x<=exit.x+5.75;x+=.25){
    const [,y,n,s]=at(x).find(r=>r[3]<westSection(x)[2]);
    assert.ok(Math.abs(s-n-2.15)<.001);
    const [,h,c,z,,,,fall]=westSection(x);
    assert.ok(Math.abs(y-(h-(c-z)*fall))<.001);
    assert.ok(Math.abs(z-s)<.001);
    if(Math.abs(x-exit.x)<exit.width/2)for(const distance of [.2,2,4,7.9]){
      assert.ok(Math.abs(elevation(deck,x,n-distance)-y)<.001);
      assert.ok(walkEarth(x,99,n-distance)<y);
    }
  }
});

test("All six north street crossings share complete Float32 edges with westbound Palm",t=>{
  const road=palmWest();
  t.after(()=>road.forEach(({geometry})=>geometry.dispose()));
  const pos=road.find(m=>m.layer===2).geometry.attributes.position;
  const edges=new Map();
  // The road winds east to west along its north edge. Matching just the
  // endpoints of the full opening can leave gaps between rounded stations.
  for(let i=0;i<pos.count;i+=3) for(let j=0;j<3;j++) {
    const a=i+j,b=i+(j+1)%3;
    if(pos.getX(a)<=pos.getX(b))continue;
    edges.set([pos.getX(b),pos.getZ(b),pos.getX(a),pos.getZ(a)].join(),[pos.getY(b),pos.getY(a)]);
  }
  assert.equal(walks.lots[0].crossing,null);
  const publicStreets=walks.lots.filter(lot=>lot.crossing!==null);
  assert.equal(publicStreets.length,6);
  for(const {crossing,cuts} of publicStreets) {
    const rows=walks.rows[crossing].filter(([x])=>x>=cuts[0][0] && x<=cuts.at(-1)[1]);
    assert.equal(rows[0][0],cuts[0][0]);
    assert.equal(rows.at(-1)[0],cuts.at(-1)[1]);
    for(let i=1;i<rows.length;i++) {
      const [x,h,,z]=rows[i-1],[u,y,,v]=rows[i];
      const heights=edges.get([x,z,u,v].map(Math.fround).join());
      assert.ok(heights,"missing road edge at "+x+" to "+u);
      assert.ok(Math.abs(heights[0]-h)<.00015 && Math.abs(heights[1]-y)<.00015);
    }
  }
});

test("Lot returns fit either frontage and reject a footprint outside its walk",()=>{
  for(const side of [-1,1]){
    const {walk,lot}=fitLotExit([[0,1,2,4],[40,2,2,4]],{...palmExits[0],x:20,side},.13);
    assert.equal(walk[0][1],1);
    assert.equal(walk.at(-1)[1],2);
    for(const [a,b,c] of lot.deck){
      assert.ok((b[2]-a[2])*(c[0]-a[0])>(b[0]-a[0])*(c[2]-a[2]));
      assert.ok([a,b,c].every(r=>side<0?r[2]<=2:r[2]>=4));
    }
  }
  assert.throws(()=>fitLotExit([[0,1,2,4],[40,2,2,4]],{...palmExits[0],x:4},.13));
});

// Geometric sweep only. Real throttle, steering and yielding are separate.
test("A four-wheel right turn crosses the apron and flush walk into the outer Palm lane",()=>{
  const {x,depth}=palmExits[0],deck=walks.lots[0].deck;
  const [, ,back]=at(x).find(r=>r[3]<westSection(x)[2]);
  const radius=7.4, endX=x-radius;
  const endZ=westSection(endX)[2]-palmSection.edge(2.5),startZ=endZ-radius;
  const path=[];
  for(let z=back-depth+1.5;z<startZ;z+=.12)path.push([x,z,0]);
  for(let i=0;i<=96;i++){
    const a=i*Math.PI/192;
    path.push([endX+radius*Math.cos(a),startZ+radius*Math.sin(a),a]);
  }
  for(const axle of [-1.3,1.3]) for(const side of [-.82,.82]) {
    let previous;
    for(const [u,v,a] of path){
      const px=u-axle*Math.sin(a)+side*Math.cos(a),pz=v+axle*Math.cos(a)+side*Math.sin(a);
      const [,h,c,curb,,,,fall]=westSection(px);
      const [,y,n]=at(px).find(r=>r[3]<c);
      const level=pz>=curb?h-Math.abs(c-pz)*fall:pz>=n?y:elevation(deck,px,pz);
      assert.ok(Number.isFinite(level),"unsupported wheel at "+px+","+pz);
      if(previous!==undefined)assert.ok(Math.abs(previous-level)<.014,"curb step at "+px);
      previous=level;
    }
  }
});
