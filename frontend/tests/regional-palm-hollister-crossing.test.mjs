import test from "node:test";
import assert from "node:assert/strict";
import {buildPalmExit4} from "../src/worldBuilder/roads/palmExit4.ts";
import {elevation} from "../src/world/palmNorthGarden.ts";
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import streets from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};

const {road,soil,paint,walks}=buildPalmExit4(crossing,streets);
const [lip,mid,grade,half]=streets.links.at(-1).rows.at(-1);
const local=face=>face.some(([x,y,z])=>x>=lip && x<=7412 && z>15452 && z<15468 && y>10);
const layer=id=>paint.filter(([k,...face])=>k===id && local(face)).map(([, ...face])=>face);
const white=layer(3),green=layer(18);

test("Hollister's north walk crosses both southbound ramps and stays clear of the bike strip",()=>{
  // Sample across the full exit flare and the narrower curved entrance.
  for(const [l,r,z,min] of [[7370,7389,15463.35,10],[7395.5,7403,15454.9,5]]){
    let bars=0,last=false;
    for(let x=l;x<=r;x+=.05){
      const y=elevation(white,x,z);
      if(y>10){
        if(!last)bars++;
        assert.ok(Math.abs(y-elevation(road,x,z)-.032)<.002,"unbacked stripe "+[x,z]);
        assert.equal(elevation(green,x,z),-Infinity);
      }
      last=y>10;
    }
    assert.ok(bars>=min,"missing stripes at "+z);
  }
  const bike=mid-half+1;
  assert.ok(elevation(green,lip+1,bike)>10);
  for(let x=lip+.35;x<7389;x+=.1)assert.equal(elevation(white,x,bike),-Infinity);
});

test("The west landing, refuge and bridge sidewalk share native support outside the driving surface",()=>{
  const panels=walks.filter(local).flatMap(([a,b,c,d])=>[[b,d,c],[b,c,a]]);
  for(const [x,z] of [[lip,15464],[7388.8,15463.45],[7390.3,15463],[7392.22,15459],
    [7394.15,15455.2],[7395.8,15454.45],[7403,15455.62],[7405.2,15457.5],
    [7406.75,15458.8],[7409.35,15460.12],[7412,15460.6]]){
    const y=elevation(panels,x,z);
    assert.ok(y>=grade-.001 && y<=grade+.131,"missing landing at "+[x,z]);
    assert.ok(Math.abs(y-elevation(soil,x,z))<.001,"unsupported sidewalk at "+[x,z]);
    assert.equal(elevation(road,x,z),-Infinity,"sidewalk over the ramp at "+[x,z]);
  }
});

test("Both sides of the north refuge turn smoothly from straight landings and follow their colliders",()=>{
  const pieces=walks.filter(face=>local(face) && face.every(([x])=>x<7400));
  const ground=soil.filter(local),pavement=road.filter(local);
  for(const [a,b,c,d] of pieces){
    for(const face of [[b,d,c],[b,c,a]]){
      const [x,y,z]=[0,1,2].map(i=>face.reduce((s,p)=>s+p[i],0)/3);
      assert.ok(Math.abs(elevation(ground,x,z)-y)<.001,"unsupported panel at "+[x,z]);
      assert.equal(elevation(pavement,x,z),-Infinity,"panel crosses the ramp at "+[x,z]);
    }
  }
  // Follow each edge separately through the split panels beside the loop.
  const follow=(start,side)=>{
    let a=start[side],heading=0;
    for(;;){
      const next=pieces.find(p=>p[side].join()===a.join());
      if(!next)return a;
      const b=next[side+1],dx=b[0]-a[0],dz=b[2]-a[2],angle=Math.atan2(dz,dx);
      assert.ok(dx>0 && Math.abs(angle-heading)<5*Math.PI/180,"abrupt bend at "+a);
      assert.ok(Math.abs(b[1]-a[1])<=.08*Math.hypot(dx,dz),"steep panel at "+a);
      heading=angle;
      a=b;
    }
  };
  const island=pieces.find(([a])=>a[0]>7385 && a[2]===mid-half);
  const nw=pieces.filter(([a])=>a[0]<7380);
  const start=nw[0][0];
  assert.deepEqual(start,[lip,grade,mid-half]);
  for(const side of [0,2]){
    let heading=0;
    for(const panel of nw) {
      const a=panel[side],b=panel[side+1];
      const angle=Math.atan2(b[2]-a[2],b[0]-a[0]);
      assert.ok(Math.abs(angle-heading)<8*Math.PI/180,"sharp end at "+a);
      heading=angle;
    }
  }
  for(const side of [0,2]){
    const [x,y]=follow(island,side);
    assert.ok(x>7396 && Math.abs(y-grade)<.001,"missed loop crossing");
  }
});

test("Both Hollister south returns meet the road, round off and stop before the signal bases",()=>{
  const z=mid+half;
  const faces=walks.filter(([a])=>a[0]>=lip && a[0]<7395 && a[2]>=z);
  const local=face=>face.some(([x,,v])=>x>=lip-1 && x<7400 && v>=z-1 && v<z+7);
  const pavement=road.filter(local),ground=soil.filter(local);
  // The former SE overlap belongs exclusively to the flare.
  const tops=faces.flatMap(([a,b,c,d])=>[[a,c,d],[a,d,b]]);
  assert.ok(elevation(pavement,7391.8,z+.2)>11);
  assert.equal(elevation(tops,7391.8,z+.2),-Infinity);
  for(const face of tops){
    const [x,y,v]=[0,1,2].map(i=>face.reduce((s,p)=>s+p[i],0)/3);
    assert.equal(elevation(pavement,x,v),-Infinity,"walk inside flare "+[x,v]);
    assert.ok(Math.abs(y-elevation(ground,x,v))<.001,"unsupported walk "+[x,v]);
  }
  for(const [tangent,side,width,y] of [[7370.07,-1,2.15,grade],[7393.87,1,2.1,grade+.13]]){
    const panels=faces.filter(([a,b])=>a[0]===tangent && b[2]>z && side*(b[0]-a[0])<0);
    assert.equal(panels.length,1);
    const [first,,back]=panels[0];
    assert.ok(faces.some(([a,b,c,d])=>side<0?b.join()===first.join() && d.join()===back.join():
      a.join()===first.join() && c.join()===back.join() && b[0]>a[0]));
    for(let i=0;i<=20;i++) {
      const angle=i*Math.PI/40;
      const px=tangent-side*3*Math.sin(angle),pz=z+3*(1-Math.cos(angle));
      const vertex=faces.find(([p])=>Math.hypot(p[0]-px,p[2]-pz)<.001);
      assert.ok(vertex && Math.abs(vertex[0][1]-y)<.001);
      const [a,,c]=vertex;
      assert.ok(Math.abs(Math.hypot(a[0]-c[0],a[2]-c[2])-width)<.001);
      assert.ok(pavement.some(face=>face.some(p=>p[0]===a[0] && p[2]===a[2])));
    }
  }
  assert.ok(Math.abs(Math.max(...tops.flat().map(p=>p[2]))-(z+3.54))<.001);
});
