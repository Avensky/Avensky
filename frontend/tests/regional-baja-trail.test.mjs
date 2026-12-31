import assert from "node:assert/strict";
import test from "node:test";
import {buildBajaTrail} from "../src/worldBuilder/roads/bajaTrail.ts";
import streets from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import plan from "../../avenlab-server/src/world/bajaTrail.json" with {type:"json"};

const {rows,guide,markers,sand}=plan;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const grade=(a,b)=>Math.abs(a[1]-b[1])/distance(a,b);
const up=(a,b,c)=>(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);

test("Both trail driveways match complete Donax edge segments including crossfall",()=>{
  assert.deepEqual(buildBajaTrail(streets),plan);
  assert.throws(()=>buildBajaTrail({links:[]}),/Missing Donax/);
  const edge=streets.links.find(link=>link.name==="Donax").rows
    .map(([x,z,y,w,fall])=>[x,y-w*fall,z+w]);
  for(const mouth of [rows[0],rows.at(-1).slice().reverse()]) {
    const i=edge.findIndex(p=>distance(p,mouth[0])<.001);
    assert.ok(i>=0);
    const width=distance(edge[i],edge[i+1]);
    assert.ok(width>11 && width<13);
    for(const p of mouth) {
      const t=distance(p,edge[i])/width;
      assert.ok(p.every((v,j)=>Math.abs(v-(edge[i][j]*(1-t)+edge[i+1][j]*t))<.001));
    }
    assert.ok(distance(mouth.at(-1),edge[i+1])<.001);
  }
});

test("The driving ribbon has consistent triangles, room to steer and bounded slopes",()=>{
  let length=0;
  for(const [i,row] of rows.entries()) {
    assert.deepEqual(guide[i],row[4]);
    assert.equal(row.length,9);
    if(guide[i][2]>=14890) assert.ok(distance(row[3],row[5])>=11.99);
    if(!i) continue;
    const prev=rows[i-1];
    length+=distance(guide[i-1],guide[i]);
    for(let j=0;j<8;j++) {
      assert.ok(up(prev[j],row[j],row[j+1])>.001);
      assert.ok(up(prev[j],row[j+1],prev[j+1])>.001);
    }
    for(const j of [3,4,5]) assert.ok(grade(prev[j],row[j])<.15);
    for(const j of [3,4]) assert.ok(grade(row[j],row[j+1])<.09);
  }
  assert.ok(length>1030 && length<1040);
  assert.ok(plan.fill.every(tri=>Math.abs(up(...tri))>.001));
});

test("Four approach ripples, two rounded dirt jumps, bank and four skewed sand dunes",()=>{
  const peaks=guide.flatMap((p,i)=>p[1]>guide[i-1]?.[1] && p[1]>guide[i+1]?.[1]?[i]:[]);
  const lips=markers.filter(([,name])=>name==="jump").map(([i])=>i);
  assert.equal(peaks.length,10);
  assert.equal(lips.length,2);
  assert.deepEqual(peaks.slice(4,6),lips);
  for(const i of lips) {
    assert.ok(guide[i][1]-guide[i-32][1]>2);
    assert.ok(grade(guide[i-1],guide[i])<.04 && grade(guide[i],guide[i+1])<.04);
  }
  const apex=Math.floor(guide.length/2);
  assert.ok(rows[apex][3][1]-rows[apex][5][1]>.95);
  const [[start,end]]=sand;
  assert.ok(start>apex && end<guide.length-1);
  for(const i of peaks.slice(6)) {
    assert.ok(i>=start && i<end && guide[i][1]>8);
    assert.ok(rows.slice(i-5,i).some(r=>Math.abs(r[3][1]-r[5][1])>.24));
  }
});
