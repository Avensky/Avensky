import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import test from "node:test";
import {buildCaysAlignment} from "../src/worldBuilder/roads/caysNorthAlignment.ts";
import {caysNorthGradeProfile,caysNorthHeightAt,caysNativeSearchDatumM} from "../src/worldBuilder/roads/caysNorthGrade.ts";
import ground from "../src/worldBuilder/roads/caysNorthGrade.json" with {type:"json"};
import grid from "../src/worldBuilder/roads/coronadoStreetGrid.json" with {type:"json"};

const a=buildCaysAlignment(grid);
const lines={points:a.points,innerLane:a.innerLane,outerLane:a.outerLane,
  westEdge:a.crossSections.map(p=>[p.westX,p.z]),eastEdge:a.crossSections.map(p=>[p.eastX,p.z])};

test("each public D24 grade follows its own registered northbound line",()=>{
  assert.equal(ground.vertical,"EPSG:5703");
  assert.equal(Object.keys(ground.tilesSha256).length,1);
  assert.equal(caysNativeSearchDatumM,2);
  for(const [key,line] of Object.entries(lines)){
    const source=ground.profiles[key], controls=caysNorthGradeProfile(key,line);
    const mm=Buffer.alloc(line.length*8);
    line.forEach(([x,z],i)=>{mm.writeInt32LE(Math.round(x*1000),i*8);mm.writeInt32LE(Math.round(z*1000),i*8+4)});
    assert.equal(createHash("sha256").update(mm).digest("hex"),source.traceSha256);
    let length=0;
    for(let i=1;i<line.length;i++)length+=Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]);
    assert.ok(Math.abs(length-source.lengthM)<1e-7);
    assert.equal(controls[0].stationM,0);
    assert.equal(controls.at(-1).stationM,source.lengthM);
    assert.ok(source.fitMaxM<.05 && source.sourceStations>=line.length);
    for(const [i,p] of controls.entries()){
      assert.ok(!i || controls[i-1].stationM<p.stationM);
      assert.equal(caysNorthHeightAt(key,line,p.stationM),p.navd88M);
    }
    assert.equal(caysNorthHeightAt(key,line,-.01),undefined);
    assert.equal(caysNorthHeightAt(key,line,length+.01),undefined);
  }
});

test("each lane has an independent crossfall and rejects stale positions",()=>{
  const h=(line,s)=>caysNorthHeightAt(line,lines[line],s);
  assert.ok(h("outerLane",0)-h("innerLane",0)>.03);
  assert.throws(()=>caysNorthHeightAt("innerLane",lines.outerLane,0),/registered/);
  assert.throws(()=>caysNorthHeightAt("points",lines.points.slice().reverse(),0),/registered/);
  const moved=lines.points.map(p=>[...p]);
  moved[65][0]+=.001;
  assert.throws(()=>caysNorthGradeProfile("points",moved),/registered/);
});
