import assert from "node:assert/strict";
import test from "node:test";
import { Color } from "three";
import { palmStation } from "../src/world/palmStation.ts";
import { palmWest } from "../src/world/palmWest.ts";
import { palmCrossing } from "../src/world/palmCrossing.ts";
import { palmLampSites } from "../src/world/palmAvenue.ts";
import { signalLayers } from "../src/world/bayColors.ts";
import { createPalmSignalCycle, palmAspect, palmOffset, palmPeriod } from "../src/world/palmSignalCycle.ts";

const sites=[7458,7383.3,7160,6928,6506,6171,5937,5358,4895,4548];

test("A westbound 35 mph progression protects both clearance intervals on every signal",()=>{
  for(const x of sites) {
    const offset=palmOffset(x);
    const pair=t=>[palmAspect(x,true,t),palmAspect(x,false,t)];
    assert.deepEqual(pair(NaN),["red","red"]);
    assert.deepEqual(pair(Infinity),["red","red"]);
    assert.deepEqual(pair(9+(7458-x)/15.65),["green","red"]);
    for(const [start,end,main,side] of [
      [0,46,"green","red"],[46,50,"amber","red"],[50,52,"red","red"],
      [52,74,"red","green"],[74,78,"red","amber"],[78,80,"red","red"],
    ]) for(let i=start;i<end;i++) for(const period of [-2,0,138]) {
      const t=period*palmPeriod+i+offset;
      assert.deepEqual(pair(t),[main,side]);
      assert.deepEqual(pair(t+.999),[main,side]);
    }
  }
});

test("Station, freeway and west-sector heads share a clock across stream seams and reloads",t=>{
  const life=new AbortController(),cycle=createPalmSignalCycle(life.signal);
  t.after(()=>life.abort());
  const counts=new Map(sites.map(x=>[x,[0,0]]));
  const batches=[];
  for(const build of [palmStation,palmCrossing,palmWest]) {
    const layers=build();
    t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
    const active=layers.filter(l=>cycle.materialFor(l.geometry));
    for(const {geometry} of active)
      assert.equal(geometry.index.count*3,geometry.attributes.position.count);
    cycle.replace(build.name,layers);
    for(const {geometry,layer} of active) {
      const p=geometry.attributes.position;
      assert.equal(geometry.index,null);
      const main=layer===signalLayers.green;
      const arrow=build===palmCrossing && p.getX(0)<7000 && !main;
      const n=arrow?9:build===palmWest && main?30:36;
      assert.equal(p.count%(3*n),0);
      for(let i=0;i<p.count;i+=3*n) {
        const x=p.getX(i);
        const site=sites.find(s=>Math.abs(s-x)<24);
        assert.ok(site,"unexpected signal at "+x);
        counts.get(site)[main?0:1]++;
        assert.ok(p.getY(i+n)>p.getY(i) && p.getY(i+2*n)>p.getY(i+n));
        batches.push({geometry,main,site,i,n});
      }
    }
  }
  assert.deepEqual([...counts.values()],[[4,2],[4,2],[4,2],[5,2],[8,2],[4,1],[4,1],[4,2],[4,2],[4,2]]);
  const colors=[0x32ff99,0xffbb23,0xff3425,0x1b2629].map(hex=>new Color(hex));
  const c=new Color();
  for(const s of [NaN,...Array.from({length:palmPeriod},(_,i)=>i),34259]) {
    cycle.tick(s);
    assert.equal(cycle.tick(s+.5),false);
    for(const {geometry,main,site,i,n} of batches) {
      const on=["green","amber","red"].indexOf(palmAspect(site,main,s));
      for(let k=0;k<3;k++) {
        const want=colors[on===k?k:3];
        c.fromBufferAttribute(geometry.attributes.color,i+k*n);
        assert.ok(Math.abs(c.r-want.r)+Math.abs(c.g-want.g)+Math.abs(c.b-want.b)<1e-5);
      }
    }
  }
  const old=batches[0].geometry;
  const revision=old.attributes.color.version;
  cycle.replace("palmStation",[]);
  cycle.tick(0);
  assert.equal(old.attributes.color.version,revision);
  const next=palmStation();
  t.after(()=>next.forEach(({geometry})=>geometry.dispose()));
  cycle.replace("palmStation",next);
  assert.ok(cycle.tick(0),"newly loaded sectors must be initialized even on the same tick");
  life.abort();
  assert.equal(cycle.tick(1),false);
});

test("16th Street signal posts and low fixtures clear the north curb opening",t=>{
  const layers=palmWest();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const north=palmLampSites(layers).filter(p=>Math.abs(p.x-5937)<25 && p.z<14660);
  assert.ok(north.some(p=>p.mastGround!==undefined));
  for(const p of north) assert.ok(Math.abs(p.x-5937)>7.5);
  for(const {geometry,layer} of layers)if(layer===8 || layer===signalLayers.red || layer===signalLayers.green){
    const p=geometry.attributes.position;
    for(let i=0;i<p.count;i++)if(Math.abs(p.getX(i)-5937)<7.5 && p.getZ(i)<14643)
      assert.ok(p.getY(i)>10.5,"low fixture above north entry");
  }
});
