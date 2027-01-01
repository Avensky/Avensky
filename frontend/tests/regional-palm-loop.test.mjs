import test from "node:test";
import assert from "node:assert/strict";
import loop from "../../avenlab-server/src/world/palmLoop.json" with {type:"json"};
import p from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import n from "../../avenlab-server/src/world/palmNorth.json" with {type:"json"};
import cycle from "../../avenlab-server/src/world/palmCycle.json" with {type:"json"};
import {samplePalm} from "../src/world/palmAvenue.ts";
import {elevation} from "../src/world/palmNorthGarden.ts";
import {palmLoop} from "../src/world/palmLoop.ts";
import {buildPalmLoop} from "../src/worldBuilder/roads/palmLoop.ts";
import {bridgeApproach} from "../src/worldBuilder/roads/bridgeApproach.ts";

test("The hill ends before the bike crossing and the ground stays low under both spans",()=>{
  assert.deepEqual(bridgeApproach(n.hill,cycle.route.filter(r=>r[0]>=cycle.crossing[0]),5,.28,.57,3.6),n.grid);
  const earth=[];
  for(let i=1;i<n.grid.length;i++) {
    const a=n.grid[i-1],b=n.grid[i];
    for(let j=0;j<10;j++) earth.push([a[j],a[j+1],b[j+1]],[a[j],b[j+1],b[j]]);
  }
  const height=x=>n.grid.find(row=>row[5][0]===x)[5][1];
  // By the crossing, the entire slab has separated from the hillside.
  const [start,end]=cycle.crossing;
  const [[pier]]=p.approachPiers;
  assert.ok(start<pier && pier<end);
  for(let x=start;x<=end;x+=.25) {
    const [,deck,c,dx,dz]=samplePalm(n.span,x);
    const w=(dx*dx+dz*dz)/dz;
    for(let u=-w;u<=w;u+=.2) {
      const ground=elevation(earth,x,c+u);
      assert.ok(Number.isFinite(ground) && deck-1.2-ground>5, "covered pier at "+[x,c+u]);
    }
  }
  // A slit through the bank would pass the clearance test but block
  // the view to Palm again beyond the trail. Follow the whole ridge.
  const lip=n.hill.findLast(row=>row[7]!==undefined)[0];
  assert.equal(lip,n.span[0][0]);
  assert.ok(lip<start && start-lip<=15);
  assert.ok(Math.abs(height(lip)-(n.span[0][1]-1.2))<.001);
  assert.ok(height(lip)-height(6950)>5 && height(6950)-height(pier)<.1);
  let prior=height(lip);
  for(const row of n.grid) {
    const [x,y]=row[5];
    if(x<=lip) continue;
    assert.ok(y<=prior+.001,"second hill below bridge at "+x);
    prior=y;
  }
  for(let x=6874;x<cycle.rejoin[1];x+=.25) {
    const [,h,z]=samplePalm(cycle.route,x);
    const w=samplePalm(cycle.widths,x)[1];
    for(const d of [-w,0,w])
      assert.ok(elevation(earth,x,z+d)<h-.05,`path at ${x} ${d}`);
  }
});

test("Westbound Palm descends around the island and shares the southbound outer shoulder",()=>{
  assert.deepEqual(buildPalmLoop(p),loop);
  const {rows,center,count,radius}=loop;
  const [cx,cz]=center;
  let angle=0;
  for(let i=0;i<=count;i++) {
    const [x,y,z]=rows[i];
    assert.ok(Math.abs(Math.hypot(x-cx,z-cz)-radius)<.001);
    if(i>0) {
      const [a,h,b]=rows[i-1],ds=Math.hypot(a-x,b-z);
      angle+=2*Math.asin(ds/(2*radius));
      assert.ok(y<=h && h-y<.06*ds);
    }
  }
  assert.ok(Math.abs(angle-1.5*Math.PI)<.001);
  for(const [x,h,z,w] of rows.slice(count+1)) {
    if(z<14622) continue;
    const [,main,y]=samplePalm(p.south,z);
    assert.ok(Math.abs(x+w-main+8.95)<.001 && Math.abs(h-y)<.001);
  }
  for(const face of [...loop.deck,...loop.soil]) {
    const [a,b,c]=face.map(q=>q.map(Math.fround));
    assert.ok(Math.abs((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]))>1e-7);
  }
});

test("The loop has continuous BRZ support, no exposed fill and planted rocky shoulders",t=>{
  const layers=palmLoop();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const road=layers.find(l=>l.layer===2).geometry.getAttribute("position");
  assert.deepEqual(Array.from(road.array),loop.deck.flat(2).map(Math.fround));
  for(const {geometry} of layers) assert.ok(Number.isFinite(geometry.boundingSphere.radius));
  for(const layer of [7,13,22]) assert.ok(layers.some(l=>l.layer===layer));
  for(let i=1;i<loop.route.length;i++) {
    const a=loop.route[i-1],b=loop.route[i],u=b[0]-a[0],v=b[2]-a[2],dist=Math.hypot(u,v);
    for(let s=0;s<dist;s+=.5) for(const d of [-.82,0,.82]) {
      const x=a[0]+(u*s-v*d)/dist,z=a[2]+(v*s+u*d)/dist,h=a[1]+(b[1]-a[1])*s/dist;
      const [,main,level]=samplePalm(p.south,z);
      const [,crown,c,north,south,,,fall]=samplePalm(p.stations,x);
      const deck=elevation(loop.deck,x,z);
      const heights=[deck];
      if(z>=north && z<=south) heights.push(crown-Math.abs(c-z)*fall);
      if(Math.abs(main-x)<=8.95) heights.push(level);
      assert.ok(heights.some(y=>Math.abs(h-y)<.09),`support ${x},${z}`);
      assert.ok(elevation(loop.soil,x,z)<h-.1,`soil ${x},${z}`);
    }
  }
});
