import palmFreewayPavement from "../../avenlab-server/src/world/palmFreewayPavement.json" with {type:"json"};
import test from "node:test";
import assert from "node:assert/strict";
import {coronadoExit,exitApproach} from "../src/worldBuilder/roads/exitApproach.ts";
import {buildPalmExit4} from "../src/worldBuilder/roads/palmExit4.ts";
import {faceElevation,elevation} from "../src/world/palmNorthGarden.ts";
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import streets from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import plan from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import detail from "../../avenlab-server/src/world/palmExit4Paint.json" with {type:"json"};

test("Exit 4 preserves the five arrow groups and the driver's left, through and right",()=>{
  assert.deepEqual(buildPalmExit4(crossing,streets),{...plan,...detail,palmFreewayPavement});
  const fan=exitApproach(coronadoExit);
  assert.deepEqual(detail.arrowGroups.map(g=>g.centers.length),[1,2,2,3,3]);
  for(const {distance,centers,movements} of detail.arrowGroups){
    assert.equal(fan(distance).count,centers.length);
    if(centers.length===3){
      assert.deepEqual(movements,["left","through","right"]);
      assert.ok(centers[0][0]>centers[1][0] && centers[1][0]>centers[2][0]);
    }
  }
  for(let d=0;d<=200;d++) {
    const step=fan(d).width-fan(d+1).width;
    assert.ok(step>=0 && step<.16);
  }
  assert.throws(()=>exitApproach({...coronadoExit,widen:[{start:72,end:42},{start:68,end:38}]}));
  assert.throws(()=>exitApproach({...coronadoExit,turns:["left","right"]}));
});

test("The outside lane crosses both exact seams, separates below the avenue and retains every stripe",()=>{
  const [z,x,y]=crossing.south.at(-1);
  for(const d of [-8.95,0,8.95])assert.ok(Math.abs(elevation(plan.road,x+d,z)-y)<.001);
  const [lip,mid,h,half]=streets.links.at(-1).rows.at(-1);
  for(const d of [-half,0,half])assert.ok(Math.abs(elevation(plan.road,lip,mid+d)-h)<.001);
  const levels=(x,z)=>plan.road.map(f=>faceElevation(f,x,z)).filter(Number.isFinite);
  assert.ok(Math.max(...levels(7520.19,mid))-Math.min(...levels(7520.19,mid))>6.9);
  assert.ok(Math.max(...levels(7520.19,mid))>12);
  assert.ok(elevation(plan.road,7420,mid)===h);
  assert.ok(elevation(plan.road,7393,15465)===h);
  for(const [,a,b,c] of detail.paint)for(const [x,y,z] of [a,b,c]) {
    assert.ok(plan.road.some(f=>{
      const gap=y-faceElevation(f,x,z);
      return gap>.02 && gap<.055;
    }),"paint off either deck at "+[x,y,z]);
  }
  for(const [x,y,z] of detail.lamps) {
    const depth=elevation(plan.soil,x,z)-y;
    assert.ok(depth>0 && depth<.25);
  }
});

test("The outside bank meets the split continuously and carries past the terminal",()=>{
  const ground=(x,z)=>elevation(plan.soil,x,z);
  for(const x of [7230,7232,7234.5]) {
    const before=ground(x,15154.11),after=ground(x,15154.13);
    assert.ok(Math.abs(before-after)<.02);
  }
  assert.ok(Number.isFinite(ground(7535,15518)));
  assert.ok(Number.isFinite(elevation(plan.road,7542,15518)));
});


test("Hollister has a backed five-lane east approach and a narrower two-in, one-out south arm",()=>{
  const [,mid,h]=streets.links.at(-1).rows.at(-1);
  const x=7379.97;
  const paint=(layer,u,v)=>detail.paint.some(([k,...face])=>k===layer && faceElevation(face,x+u,mid+v)!==undefined);
  // Count both through dividers, left pocket, outer bike stripes and separator.
  for(const v of [-2.5,-1.5,-.5,1.5,2.5])assert.ok(paint(3,13,v*3.35));
  for(const v of [-.34,.34])assert.ok(paint(4,13,3.35/2+v));
  assert.ok(paint(3,20,0) && paint(3,18.66,1.4)); // WB left points south
  assert.ok(paint(18,-9,-9.5));
  assert.ok(paint(3,2.2,22) && paint(3,.8,20.66)); // NB left points west
  assert.ok(paint(3,3.9,24) && paint(3,7.3,24));
  assert.ok(paint(3,9,19.55) && !paint(3,9,22)); // parking ticks
  assert.ok(!paint(3,-3,24));
  for(const [u,v] of [[0,0],[12,-9.7],[37,9.5],[32,-3],[-5,39],[6,38],[9,35]]) {
    assert.equal(elevation(plan.road,x+u,mid+v),h);
    assert.ok(Math.abs(elevation(plan.soil,x+u,mid+v)-(h-.42))<.001);
  }
  assert.ok(!Number.isFinite(elevation(plan.road,x,mid+46)));
});

test("Before the return there are two through, a left and a right. The crest carries only the through lanes",async()=>{
  const {coronadoProfile}=await import("../src/worldBuilder/roads/coronadoOverpass.ts");
  const mid=15475.615;
  for(const [x,d] of [[7416,-1],[7684,1]]) {
    const s=coronadoProfile(x);
    assert.equal(s.cycleLanes,1);
    assert.equal(s.edge(d),14);
    assert.ok(s.edge(d)-s.traffic-s.bicycle>2.9);
    assert.ok(Math.abs(s.edge(-d)-s.traffic-s.bicycle)<.001);
    assert.equal(Math.sign(s.yellow),-d);
    assert.ok(detail.paint.some(([k,...face])=>k===18 && faceElevation(face,x,mid+d*9.5)!==undefined));
    for(const v of [-10,-6,-3,0,3,6,10,12.5])
      assert.ok(elevation(plan.road,x,mid+d*v)>10);
  }
  const crest=coronadoProfile(7536);
  assert.ok(crest.west===0 && crest.east===0 && crest.south===0 && crest.north===0);
  assert.equal(crest.traffic-crest.inside,2*3.35);
  for(const x of [7506,7520,7553,7566]){
    const levels=plan.road.map(face=>faceElevation(face,x,mid)).filter(Number.isFinite);
    assert.ok(Math.max(...levels)-Math.min(...levels)>6.8 && Math.min(...levels)>8.25);
  }
});

test("Each side of the overpass has one undivided bicycle lane, including both green crossings",async()=>{
  const {coronadoProfile}=await import("../src/worldBuilder/roads/coronadoOverpass.ts");
  const mid=15475.615;
  const white=detail.paint.filter(([layer])=>layer===3).map(([, ...face])=>face);
  for(let x=7412;x<=7698;x++){
    const s=coronadoProfile(x);
    assert.equal(s.cycleLanes,1);
    for(const d of [-1,1]){
      const z=mid+d*(s.traffic+s.bicycle/2);
      assert.ok(!white.some(face=>faceElevation(face,x,z)>9),"extra bicycle divider at "+[x,z]);
    }
  }
});

test("Only the eastbound sidewalk crosses I-5 and both north landings meet the curb",()=>{
  const {walks,curbs}=detail,mid=15475.615;
  const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,`${a} differs from ${b}`);
  const [start,,back]=curbs[0],[,end,,far]=curbs.at(-1);
  assert.equal(start[0],7412);
  assert.equal(end[0],7690);
  assert.ok(walks.some(([,b,,d])=>b.join()===start.join() && d.join()===back.join()));
  assert.ok(walks.some(([a,,c])=>a.join()===end.join() && c.join()===far.join()));
  assert.ok(!walks.some(([a,b])=>a[0]<7690 && b[0]>7412 && a[2]>mid-17 && a[2]<mid));
  for(const [i,[a,b,c,d]] of curbs.entries()){
    if(i)assert.deepEqual([a,c],[curbs[i-1][1],curbs[i-1][3]]);
    near(a[2]-c[2],i===0?2.1:.4);
    near(b[2]-d[2],i===curbs.length-1?2.1:.4);
    if(b[0]<=7470)for(let x=a[0];x<=b[0];x+=.5){
      const bank=c[2]+(d[2]-c[2])*(x-a[0])/(b[0]-a[0])-.05;
      assert.ok(Number.isFinite(elevation(plan.soil,x,bank)),"gap beside the curb at "+x);
    }
    if(a[0]<7470 || b[0]>7600)continue;
    const x=(a[0]+b[0])/2,edge=(a[2]+b[2])/2;
    const south=walks.find(([l,r])=>l[0]===a[0] && r[0]===b[0] && l[2]>mid);
    assert.ok(south);
    near(south[2][2]-south[0][2],2.1);
    // The removed walk must not leave a flat shelf above the freeway.
    const top=(a[1]+b[1])/2;
    near(elevation(plan.soil,x,edge-.1),top);
    assert.ok(elevation(plan.soil,x,edge-1)<top-1);
    near(elevation(plan.soil,x,(south[0][2]+south[1][2])/2+1),top);
    // Match the inner face of the parapet along every span section.
    for(const p of [a,b])assert.ok(plan.walls.some(face=>face.some(([u,y,z])=>
      u===p[0] && y>p[1]+1 && Math.abs(z-(p[2]-.17))<.001)));
  }
});

test("Both entrance drives begin in an avenue through lane and sweep the entire right turn",()=>{
  const mid=15475.615;
  for(const [d,guide] of [[-1,plan.routes.coronadoLoopSouth],[1,plan.routes.coronadoLoopNorth]]) {
    const [x,,z]=guide[0];
    assert.ok(Math.abs(d*(z-mid)-5.225)<.001);
    const mouth=guide.findIndex(q=>d*(q[2]-mid)>24);
    assert.ok(mouth>0 && d*(guide[mouth][0]-x)>75);
    // Move a 4.6 by 1.9 metre footprint through each turn. Sample along
    // both sides so the rear quarter cannot cut across a planted corner.
    for(let i=1;i<=mouth;i++){
      const a=guide[i-1],b=guide[i],dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
      for(let s=0;s<=length;s+=.45)for(const side of [-.95,.95])for(const end of [-2.3,0,2.3]){
        const u=a[0]+((s+end)*dx-side*dz)/length;
        const v=a[2]+((s+end)*dz+side*dx)/length;
        assert.ok(elevation(plan.road,u,v)>10,"missing pavement at "+[u,v]);
      }
    }
  }
});
