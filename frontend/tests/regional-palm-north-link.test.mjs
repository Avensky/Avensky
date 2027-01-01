import assert from "node:assert/strict";
import test from "node:test";
import palm from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import north from "../../avenlab-server/src/world/palmNorth.json" with {type:"json"};
import exit from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import paint from "../../avenlab-server/src/world/palmExit4Paint.json" with {type:"json"};
import {samplePalm} from "../src/world/palmAvenue.ts";
import {elevation} from "../src/world/palmNorthGarden.ts";
import {exit4KeyAt} from "../src/world/palmExit4Surface.ts";

const {northToPalm,coronadoLoopNorth,outerToNorth}=exit.routes;
const distance=([x,,z],[a,,b])=>Math.hypot(x-a,z-b);

test("Both entrances feed the same right lane and reach the existing Palm exit",()=>{
  assert.deepEqual(outerToNorth.at(-1),coronadoLoopNorth.at(-1));
  const path=[coronadoLoopNorth.at(-1),...northToPalm,...north.routes.diverge];
  for(let i=1;i<path.length;i++) {
    const a=path[i-1],b=path[i],len=distance(a,b);
    assert.ok(len>0 && len<22 && b[2]<a[2]);
    assert.ok(Math.abs(a[1]-b[1])<(b[2]>=14884?.025:.05)*len, "freeway grade at "+a[2]);
  }
  assert.deepEqual(north.routes.diverge.at(-1),north.routes.left[0]);
  const [z,x,y]=palm.north.at(-1);
  assert.deepEqual(northToPalm.at(-1),[+(x+5.475).toFixed(4),y,z]);
  for(const d of [-8.95,8.95])assert.ok(exit.road.flat().some(([u,h,v])=>u===+(x+d).toFixed(4) && h===y && v===z));
  for(const d of [-7.3,7.3]) {
    const line=paint.paint.filter(([l])=>l===(d<0?4:3)).map(f=>f.slice(1));
    assert.ok(elevation(line,x+d,z+.01)>y);
  }
});

// Intersect actual triangles with an east-west line below both bridges.
// Upper decks and ramps must never count as support for the lower road.
const below=faces=>faces.filter(face=>face.every(([,y])=>y<10));
const road=below(exit.road);
const yellow=below(paint.paint.filter(([layer])=>layer===4).map(t=>t.slice(1)));
function intervals(faces,z) {
  const spans=[];
  for(const tri of faces){
    const hits=[];
    for(let i=0;i<3;i++){
      const a=tri[i],b=tri[(i+1)%3];
      if((a[2]<=z)!==(b[2]<=z))hits.push(a[0]+(b[0]-a[0])*(z-a[2])/(b[2]-a[2]));
    }
    if(hits.length)spans.push(hits.sort((a,b)=>a-b));
  }
  return spans;
}

function section(z) {
  const [,center,height,half]=samplePalm(exit.divider,z);
  const markings=intervals(yellow,z).flat();
  const spans=intervals(road,z);
  const stripes=[palm.south,palm.north].map((rows,i)=>{
    const side=i===0?-1:1;
    // Palm's original freeway ribbons and stripes end at different stations.
    if(z<rows.at(-1)[0]){
      const [,x]=samplePalm(rows,z);
      spans.push([x-8.95,x+8.95]);
      return x-side*7.3;
    }
    return center+side*Math.min(...markings.map(x=>(x-center)*side).filter(d=>d>0));
  });
  return {center,height,half,spans,stripes};
}

test("Two paved emergency shoulders flank one continuous I-5 divider",()=>{
  const {divider}=exit;
  assert.equal(divider[0][0],palm.south[0][0]);
  assert.equal(divider.at(-1)[0],15592);
  for(const [i,[z,x,h,half]] of divider.entries()){
    assert.ok(!i || z>divider[i-1][0]);
    assert.ok(Number.isFinite(x+h+half) && half>.15);
  }
  let prev=section(divider[0][0]+.01);
  for(let z=divider[0][0]+.51;z<divider.at(-1)[0];z+=.5){
    const row=section(z),{center,height,half,spans,stripes}=row;
    for(const [i,x] of stripes.entries()){
      const scale=Math.hypot(1,(x-prev.stripes[i])/.5);
      assert.ok(Number.isFinite(x) && (Math.abs(center-x)-half)/scale>=2,"inside shoulder at "+z);
    }
    let end=stripes[0];
    for(const [l,r] of spans.sort((a,b)=>a[0]-b[0])){
      if(l<=end+.002)end=Math.max(end,r);
    }
    assert.ok(end>=stripes[1],"gap between yellow lines at "+z);
    const y=elevation(road,center,z);
    assert.ok(Math.abs(y-height)<.05,"divider must follow pavement at "+z);
    prev=row;
  }
});

test("The flared divider keeps all seven bridge shafts off both shoulders",()=>{
  const posts=[
    north.piers.find(([,z])=>z===14626),
    ...[14651,14661.4,14671.8].map(z=>[7073,z,.76]),
    ...[-7,0,7].map(d=>[7536.5+.87*d,15475.615+d,.82]),
  ];
  // The flares run diagonally at Coronado. Check the shaft perimeter
  // against the interpolated wall edges, not just its east-west diameter.
  for(const [x,z,radius] of posts)for(let i=0;i<64;i++){
    const angle=i*Math.PI/32;
    const [,center,,half]=samplePalm(exit.divider,z+radius*Math.sin(angle));
    assert.ok(Math.abs(x+radius*Math.cos(angle)-center)<=half+.001,"exposed pier at "+[x,z]);
  }
});

test("All four lanes in each direction clear the banks through the bend",()=>{
  const local=faces=>faces.filter(t=>t.every(([,y,z])=>y<10 && z>15045 && z<15330));
  const asphalt=local(road),soil=local(exit.soil);
  for(let z=15090.25;z<15290;z+=.5) {
    const {stripes}=section(z),next=section(z+.5).stripes;
    for(const [i,line] of stripes.entries()){
      const scale=Math.hypot(1,(next[i]-line)/.5);
      for(const lane of [0,1,2,3])for(const tire of [-1,1]) {
        const x=line+(i===0?-1:1)*scale*(3.65*(lane+.5)+tire);
        const y=elevation(asphalt,x,z);
        assert.ok(y>7.7 && y<9.3 && exit4KeyAt(x,z),"tire support at "+[x,z]);
        assert.ok(elevation(soil,x,z)<y-.05,"bank crossing at "+[x,z]);
      }
    }
  }
});
