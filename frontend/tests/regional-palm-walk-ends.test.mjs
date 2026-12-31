import assert from "node:assert/strict";
import test from "node:test";
import {buildPalmStreets} from "../src/worldBuilder/roads/palmStreets.ts";
import {roundWalkEnd} from "../src/worldBuilder/roads/roundWalkEnd.ts";
import {joinPalmWalks,streetLinks} from "../src/worldBuilder/roads/sideStreetFit.ts";
import west from "../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import walks from "../../avenlab-server/src/world/palmWalks.json" with {type:"json"};

const area=(a,b,c)=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);

function checkCap(previous,cap) {
  // Follow the outline from the straight curb around both fillets and
  // back onto the straight outer edge. Include the flat at the very tip.
  const path=[previous,...cap].map(p=>p.slice(0,3));
  path.push(...[...cap].reverse().map(p=>p.slice(3)),previous.slice(3));
  for(let i=2;i<path.length;i++) {
    const a=path[i-2],b=path[i-1],c=path[i];
    const dot=(b[0]-a[0])*(c[0]-b[0])+(b[2]-a[2])*(c[2]-b[2]);
    const angle=Math.abs(Math.atan2(area(a,b,c),dot));
    assert.ok(angle<Math.PI/18,"corner step exceeds 10 degrees");
  }
  // Match the client and native diagonal after world coordinates are
  // reduced to single precision. No collapsed or inverted triangles.
  const rows=cap.map(row=>row.map(Math.fround));
  const sign=Math.sign(area(rows[0],rows[0].slice(3),rows[1].slice(3)));
  for(let i=1;i<rows.length;i++) {
    const a=rows[i-1],b=a.slice(3),d=rows[i],c=d.slice(3);
    assert.ok(sign*area(a,b,c)>0 && sign*area(a,c,d)>0);
    for(const k of [0,3]) {
      const p=cap[i-1],q=cap[i];
      assert.ok(Math.abs(p[k+1]-q[k+1])<=.08001*Math.hypot(p[k]-q[k],p[k+2]-q[k+2]));
    }
  }
}

test("Both sides of the four Coronado stubs finish inside their own last panel",()=>{
  const {roads,links}=buildPalmStreets(west);
  const tagged=roads.filter(s=>s.roundWalkAt!==undefined);
  assert.deepEqual(tagged.map(s=>s.name).sort(),["Green Bay St","Green Bay St access","Nestor Way","Nestor Way access"]);
  for(const trail of [false,true]) {
    const {caps,runs}=joinPalmWalks(west,walks,streetLinks(trail,links),roads);
    assert.equal(caps.length,8);
    for(const street of tagged) {
      const [z,x,y,w,g]=street.rows.find(r=>r[0]===street.roundWalkAt);
      for(const d of [-1,1]) {
        const cap=caps.find(c=>Math.abs(c.at(-1)[2]-z)<1e-6 && d*(c.at(-1)[0]-x)>0);
        assert.ok(cap);
        const run=runs.find(r=>r[0]===cap[0] || r.at(-1)===cap[0]);
        checkCap(run[0]===cap[0]?run[1]:run.at(-2),cap);
        const tip=cap.at(-1);
        for(const k of [0,3]) {
          assert.ok(d*(tip[k]-x)>w && d*(tip[k]-x)<w+2.15);
          assert.ok(Math.abs(tip[k+1]-(y-w*g))<1e-6 && Math.abs(tip[k+2]-z)<1e-6);
        }
      }
    }
  }
});

test("Short east and west landings keep a straight run before the radius",()=>{
  for(const direction of [-1,1]) {
    const previous=[7390,11,15486,7390,11,15488.1];
    const tip=[7390+direction*.54,11,15486,7390+direction*.54,11,15488.1];
    const cap=roundWalkEnd(previous,tip);
    assert.ok((cap[0][0]-previous[0])*direction>0);
    assert.equal(cap.at(-1)[0],tip[0]);
    checkCap(previous,cap);
  }
});
