import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {emptyLayout,layoutJSON,parseLayoutText,pieceById} from "../src/worldBuilder/document/layoutDocument.ts";
import {placeSceneKit} from "../src/worldBuilder/generation/sceneKits.ts";
import {districtKits,districtKit} from "../src/worldBuilder/generation/districtKits.ts";
import {worldProp,searchWorldProps} from "../src/worldBuilder/props/worldPropCatalog.ts";
import {propUses} from "../src/worldBuilder/props/cityCuration.ts";
import {works,verifyIndustry} from "../src/worldBuilder/industry/catalog.ts";
import {resourceSites} from "../src/worldBuilder/industry/resources.ts";
import {bellPulse,playBell} from "../src/worldBuilder/scene/crossingBell.ts";

test("classify every city node, preserve manual items, and distinguish source identity from variants",()=>{
  for(let i=1;i<=246;i++){
    const prop=worldProp("stage-prop-"+i);
    assert.ok(propUses.includes(prop.use),prop.id);
  }
  for(const id of [1,4,5,134,148,149,163,178,179])assert.equal(worldProp("stage-prop-"+id).status,"Manual only");
  for(const [first,other] of [["stage-prop-139","stage-prop-187"],["works-045","city-container-crane"],["stage-prop-55","stage-prop-208"]]){
    const p=worldProp(first);
    assert.ok(p.alternativeIds.includes(other));
    assert.ok(!p.sameArtIds.includes(other));
    assert.equal(worldProp(other).status,"Variant");
  }
  for(const [q,id] of [["gumball",121],["donation",116],["bike parking",219],["shipping office",11]]){
    assert.ok(searchWorldProps(q).some(p=>p.id==="stage-prop-"+id),q);
  }
});

test("district templates stay editable through rotation, save, and reload",()=>{
  for(const kit of districtKits){
    const {layout,groupId}=placeSceneKit(emptyLayout("district"),kit.id,null,[200,6,300],33);
    const doc=parseLayoutText(layoutJSON(layout));
    assert.deepEqual(doc,layout);
    assert.equal(new Set(doc.objects.map(o=>o.id)).size,doc.objects.length);
    assert.equal(doc.groups.find(g=>g.id===groupId).objectIds.length,doc.objects.length);
    assert.ok(doc.objects.every(o=>worldProp(o.piece)?.status!=="Manual only"));
    for(const site of resourceSites(doc.objects))assert.deepEqual(site.position,doc.objects.find(o=>o.id===site.id).position);
  }
});

test("community park has ten playground footprints, clear cargo stacks and a level ladder landing",()=>{
  const park=districtKit("park-community");
  const meadow=park.find(o=>o.name==="Community meadow");
  assert.ok(meadow.size[0]*meadow.size[2]>=10*56*40);
  assert.ok(park.some(o=>o.piece==="city-toddler-kids-playground"));
  assert.ok(park.filter(o=>o.piece==="coastal-feather-palm").length>=20);
  const stacks=districtKit("works-terminal").filter(o=>o.piece==="works-043");
  assert.equal(stacks.length,96);
  assert.equal(new Set(stacks.map(o=>String(o.position))).size,96);
  assert.ok(stacks.every(o=>Math.abs(o.position[0])-o.size[0]/2>8));
  const yard=districtKit("works-yard");
  const top=id=>{const o=yard.find(o=>o.piece===id);return o.position[1]+o.size[1];};
  assert.ok(Math.abs(top("works-access-ladder")-top("works-deck"))<1e-6);
  assert.ok(resourceSites(districtKit("works-energy")).some(o=>o.service==="Fuel refining"));
});

test("all private ranges point to distinct compatible buffers and retain their piece IDs",async()=>{
  const ids=new Set();
  let next=works.atlas[0]+works.atlas[1];
  for(const m of works.models){
    assert.ok(!ids.has(m.id)&&pieceById(m.id),m.id);
    ids.add(m.id);
    assert.equal(m.ranges.length,4);
    for(const [off,n] of m.ranges){
      assert.ok(off>=next&&off%4===0&&n>0&&off+n<=works.bytes);
      next=off+n;
    }
    assert.equal(m.ranges[3][1],m.triangles*3*(m.wide?4:2));
    assert.equal(m.ranges[0][1],m.ranges[1][1]);
    assert.equal(m.ranges[2][1]*3,m.ranges[0][1]*2);
  }
  assert.equal(works.models.filter(m=>m.id.startsWith("works-")).length,82);
  await assert.rejects(verifyIndustry(new Blob(["bad"])));
  if(process.env.AVENSKY_SITE_GLB){
    const raw=readFileSync(process.env.AVENSKY_SITE_GLB);
    await verifyIndustry(new Blob([raw]));
    assert.equal(raw.subarray(works.atlas[0]+1,works.atlas[0]+4).toString(),"PNG");
    for(const m of works.models){
      const [off,n]=m.ranges[3],limit=m.ranges[0][1]/12;
      const ids=m.wide?new Uint32Array(raw.buffer,raw.byteOffset+off,n/4):new Uint16Array(raw.buffer,raw.byteOffset+off,n/2);
      assert.ok(ids.every(i=>i<limit),m.id);
    }
  }
});

test("warning bell fades out with distance, respects silence and releases every voice",()=>{
  assert.equal(bellPulse(95,1),0);
  assert.equal(bellPulse(2,0),0);
  assert.ok(bellPulse(8,1)>bellPulse(40,1));
  let stopped=0,disconnected=0;
  const gain={setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}};
  function voice(){return {connect(o){return o;},disconnect(){disconnected++;},frequency:{},gain,start(){},stop(){stopped++;this.onended();}};}
  playBell({currentTime:1,createOscillator:voice,createGain:voice},{},.2);
  assert.equal(stopped,3);assert.equal(disconnected,6);
});

test("sports annex meets the path and keeps court paint clear of physics",()=>{
  const courts=districtKit("park-athletics");
  const campus=districtKit("park-campus");
  for(const [id,count] of [["stage-prop-38",1],["skate-bank",2],["skate-rail",2],["basketball-goal",2],["tennis-net",2]]){
    assert.equal(courts.filter(o=>o.piece===id).length,count);
    assert.equal(campus.filter(o=>o.piece===id).length,count);
  }
  for(const o of courts.filter(o=>o.piece.endsWith("-lines")||/circle|Three point/.test(o.name)))assert.equal(o.solid,false);
  const gate=campus.find(o=>o.name==="Park connection");
  assert.equal(gate.position[2]-gate.size[2]/2,63);
  const wing=campus.find(o=>o.name==="Sports lawn");
  assert.equal(wing.position[2]-wing.size[2]/2,63);
  assert.equal(new Set(campus.map(o=>o.id)).size,campus.length);
});
