import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import streets from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};

test("Saturn landing stays on the southbound guide with the complete BRZ footprint paved",()=>{
  const src=readFileSync(new URL("../../avenlab-server/src/world/regional_mixed_room/teleport.rs",import.meta.url),"utf8");
  const pin=src.match(/"saturn-south",\s*"[^"]+",\s*\[([^\]]+)\]/);
  assert.ok(pin);
  const [x,y,z,yaw]=pin[1].split(",").map(Number);
  const line=streets.routes.saturnSouth;
  const i=line.findIndex(([u,h,v])=>Math.hypot(x-u,y-h,z-v)<.01);
  assert.ok(i>0 && i<line.length-1);
  const a=line[i-1],b=line[i+1];
  assert.ok(Math.abs(yaw-Math.atan2(b[0]-a[0],b[2]-a[2]))<.01);
  for(const across of [-1,0,1])for(const along of [-2.2,0,2.2]){
    const u=x+across*Math.cos(yaw)+along*Math.sin(yaw);
    const v=z-across*Math.sin(yaw)+along*Math.cos(yaw);
    const {rows}=streets.roads.find(r=>r.name==="Saturn" && r.rows[0][0]<=v && v<=r.rows.at(-1)[0]);
    const j=rows.findIndex(r=>r[0]>=v);
    const p=rows[j-1],q=rows[j],t=(v-p[0])/(q[0]-p[0]);
    const [,center,height,width,fall]=p.map((k,n)=>k+(q[n]-k)*t);
    assert.ok(u>center-width && u<center);
    if(!along && !across)assert.ok(Math.abs(height-(center-u)*fall-y)<.005);
  }
});
