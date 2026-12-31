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
