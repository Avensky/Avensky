import { roadSigns } from "../src/world/roadSigns.ts";
import assert from "node:assert/strict";
import test from "node:test";
import plan from "../../avenlab-server/src/world/palmMain.json" with {type:"json"};
import palm from "../../avenlab-server/src/world/palmNorth.json" with {type:"json"};
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import { buildPalmMain } from "../src/worldBuilder/roads/palmMain.ts";
import { mainEarth, mainSection, onPalmMain, supersededMain } from "../src/world/palmMainSurface.ts";
import { palmMain, nearPalmMain } from "../src/world/palmMain.ts";
import { elevation } from "../src/world/palmNorthGarden.ts";

const {rows,deck,soil,route,nose,split,bridge}=plan;
const north=rows[0][0], south=rows.at(-1)[0];

test("Exit 5B fits the signed north join and Palm's full crown, shoulder and guide",()=>{
  assert.deepEqual(buildPalmMain(palm.crown),plan);
  const [z,x]=crossing.north[0];
  assert.equal(south,z);
  for(const [d,h] of palm.crown) assert.ok(Math.abs(elevation(deck,x+d,z)-h)<.0001);
  const [,l,r,h]=palm.entry[0];
  assert.deepEqual(rows.at(-1).slice(4,7),[l,r,h]);
  assert.deepEqual(route[0],[7055.54,5.751,z]);
  for(const key of ["straight","westRight","flyoverRight"]) {
    const [u,,v]=palm.routes[key].at(-1);
    assert.ok(Math.abs((u-route[0][0])/(v-z)-.09345)<.002);
  }
  for(const [u,h] of [[6922.44,6.046],[6930.3,6.161],[6938.16,6.042]]) {
    assert.ok(Math.abs(elevation(deck,u,north)-h)<.001);
  }
  assert.ok(Math.abs((14675.95-nose)-1207)<5);
  for(const [a,b,c] of [...deck,...soil])
    assert.ok((b[2]-a[2])*(c[0]-a[0])>(c[2]-a[2])*(b[0]-a[0]));
});

test("All four I-5 lanes and both wheel paths on the continuing auxiliary lane stay paved",()=>{
  const prior=[];
  for(let z=south;z>=north;z-=.5) {
    const [,l,r,y,w,e,h,x,guide]=mainSection(z);
    const lanes=[x-5.475,x-1.825,x+1.825,x+5.475,guide];
    if(z>=nose) assert.ok(Math.abs(r-w)<1e-5);
    else {
      assert.ok(w>r && !onPalmMain((r+w)/2,z));
      assert.ok(!Number.isFinite(elevation(deck,(r+w)/2,z)));
    }
    if(z>=split && z<13995) assert.ok(Math.abs(guide-x-9.125)<.001);
    assert.ok(l<=x-7.3 && x+7.3<=r && guide+1.75<=e+.001);
    for(const [i,u] of lanes.entries()) for(const d of [-.96,.96]) {
      const k=2*i+(d>0?1:0),v=elevation(deck,u+d,z);
      assert.ok(nearPalmMain(u+d,z) && onPalmMain(u+d,z));
      assert.ok(Math.abs(v-(i===4?h:y))<.13,"missing deck at "+[u+d,z]);
      if(z<south) assert.ok(Math.abs(v-prior[k])<.025,"grade discontinuity at "+[u+d,z]);
      prior[k]=v;
    }
    if(z>bridge[0]+plan.tie && z<bridge[1]-plan.tie)
      assert.ok(!Number.isFinite(elevation(soil,x,z)));
  }
});

test("Signed ground and face ownership stay local to the northbound window",()=>{
  for(const [w,e,n,s] of plan.cut) {
    const [,l,,h,,r,,x]=mainSection((n+s)/2);
    assert.ok(supersededMain(w,h,n) && supersededMain(x,h,s-.01));
    assert.ok(!supersededMain(e,h,n) && !supersededMain(x-14,h,n));
    assert.equal(mainEarth(l-2.1,12,(n+s)/2),12);
    assert.equal(mainEarth(r+2.1,12,(n+s)/2),12);
    assert.ok(mainEarth(x,12,(n+s)/2)<=h-.4);
    assert.equal(mainEarth(x,h-8,(n+s)/2),h-8);
  }
  assert.ok(!supersededMain(rows[0][7],0,north-.01));
  assert.ok(!supersededMain(rows.at(-1)[7],0,south));
  assert.ok(!nearPalmMain(6300,13500) && !nearPalmMain(7000,14800));
});

test("Both Main bridge seats meet the full slab width, then slope away to an open channel",()=>{
  const {tie,slab}=plan;
  assert.equal(bridge[1]-bridge[0]-2*tie,70);
  for(const [i,joint] of bridge.entries()) {
    for(const across of [0,.1,.3,.5,.75,.9,1]) {
      let prior=Infinity;
      for(let j=0;j<=tie;j++) {
        const z=joint+(i?-j:j);
        const [,l,,h,,e]=mainSection(z);
        const x=l+across*(e-l),seat=elevation(soil,x,z);
        if(!j) assert.ok(Math.abs(seat-(h-slab))<.0001);
        assert.ok(Number.isFinite(seat) && seat<prior && seat<=h-slab+.0001);
        assert.ok(mainEarth(x,20,Math.fround(z))<seat);
        prior=seat;
      }
    }
  }
});

test("Rendered road and earth match native triangles and markings stay above pavement",t=>{
  const parts=palmMain();
  t.after(()=>parts.forEach(p=>p.geometry.dispose()));
  for(const {layer,geometry} of parts) {
    const p=geometry.getAttribute("position");
    assert.ok(p.array.every(Number.isFinite));
    if(layer===2 || layer===5) assert.deepEqual(p.array,new Float32Array((layer===2?deck:soil).flat(2)));
    if(layer===3 || layer===4) for(let i=0;i<p.count;i++) {
      const x=p.getX(i),z=Math.max(north,Math.min(south,p.getZ(i)));
      const dy=p.getY(i)-elevation(deck,x,z);
      assert.ok(dy>.02 && dy<.06,"paint height at "+[x,z,dy]);
    }
  }
  for(const layer of [2,3,4,5,7,8,16]) assert.ok(parts.some(p=>p.layer===layer));
  // Green panels now have their own signed hardware and face material.
  assert.deepEqual(roadSigns(parts).map(s=>[s.kind,s.number,s.text,s.yaw]),
    [["exit","5B","Main Street",0],["gore","5B",undefined,0]]);
});
