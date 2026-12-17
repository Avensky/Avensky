import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { terrainGeometry } from "../src/worldBuilder/scene/terrainSurface.ts";
import { cityRoadPaint } from "../src/worldBuilder/scene/cityRoadPaint.ts";
import { railObjects } from "../src/worldBuilder/fences/railRuns.ts";
import { signalApproach, signalIndication } from "../src/worldBuilder/props/trafficSignal.ts";

const {objects}=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json",import.meta.url))).authored_layout;
const paint=cityRoadPaint(objects);
function painted(points,x,z) {
  for(let i=0;i<points.length;i+=9) {
    const ax=points[i],az=points[i+2],bx=points[i+3],bz=points[i+5],cx=points[i+6],cz=points[i+8];
    const det=(bx-ax)*(cz-az)-(bz-az)*(cx-ax);
    if(Math.abs(det)<1e-7)continue;
    const u=((x-ax)*(cz-az)-(z-az)*(cx-ax))/det, v=((bx-ax)*(z-az)-(bz-az)*(x-ax))/det;
    if(u>=-1e-5 && v>=-1e-5 && u+v<=1.00001)
      return points[i+1]+(points[i+4]-points[i+1])*u+(points[i+7]-points[i+1])*v;
  }
}
test("city lane paint follows both sloping gateways, stops at cross streets, and marks the packed Downtown slabs",()=>{
  for(const city of [2,3]) {
    const o=objects.find(o=>o.id===`drivable-city-${city}-gateway-0`);
    for(let i=4;i<o.terrain.points.length-4;i+=4){
      const a=o.terrain.points[i].map((p,j)=>o.position[j]+p*o.size[j]);
      const b=o.terrain.points[i+1].map((p,j)=>o.position[j]+p*o.size[j]);
      const width=Math.hypot(b[0]-a[0],b[2]-a[2]);
      for(const [mesh,t] of [[paint.yellow,.5+.15/width],[paint.white,.55/width]]) {
        const p=a.map((v,j)=>v+(b[j]-v)*t);
        const y=painted(mesh,p[0],p[2]);
        assert.ok(Math.abs(y-p[1]-.026)<.003,`city ${city}, station ${i}, ${y} vs ${p[1]}`);
      }
    }
  }
  for(const x of [-1220,1310,1570]) {
    assert.equal(painted(paint.yellow,x,30),undefined);
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      assert.ok(painted(paint.white,x-8*dx-2*dz,30-8*dz+2*dx)>.06,"incoming stop bar");
      assert.equal(painted(paint.white,x-8*dx+2*dz,30-8*dz-2*dx),undefined,"outbound lane stays open");
    }
  }
  const slab=objects.find(o=>o.id==="pavement-8");
  const p=slab.parts[1],w=slab.size;
  assert.ok(Number.isFinite(painted(paint.yellow,slab.position[0]+p.position[0]*w[0]+.15,slab.position[2]+p.position[2]*w[2])));
});

test("curved asphalt gutters use each row's true horizontal width in metres after resizing", () => {
  const gateway = objects.find(o => o.id === "drivable-city-3-gateway-0");
  const road = {...gateway, size: [gateway.size[0] * .7, gateway.size[1] * 2, gateway.size[2] * 1.3]};
  const mesh = terrainGeometry(road, "asphalt");
  const banks = mesh.getAttribute("streetBanks");
  const points = road.terrain.points;
  assert.equal(banks.itemSize, 2);
  assert.equal(banks.count, points.length);
  for (let left = 0; left < points.length; left += 2) {
    const right = left + 1;
    const dx = (points[right][0] - points[left][0]) * road.size[0];
    const dz = (points[right][2] - points[left][2]) * road.size[2];
    const width = Math.hypot(dx, dz);
    assert.equal(banks.getX(left), 0);
    assert.equal(banks.getY(right), 0);
    assert.ok(Math.abs(banks.getY(left) - width) < .001);
    assert.ok(Math.abs(banks.getX(right) - width) < .001);
  }
  mesh.dispose();
});

test("breakaway approach panels track both curbs and leave both turns open",()=>{
  for(const [city,prefix] of [[2,"west"],[3,"east"]]) {
    const o=objects.find(o=>o.id===`drivable-city-${city}-gateway-0`);
    const grid=o.terrain.points.map(p=>p.map((v,j)=>o.position[j]+v*o.size[j]));
    const runs=objects.filter(o=>o.id.startsWith(prefix+"-gateway-rails-"));
    const panels=railObjects(runs);
    assert.ok(panels.length>95);
    for(const panel of panels) {
      assert.ok(panel.solid && panel.destruction.enabled && panel.size[0]<=3.601);
      const m=panel.position, side=Number(panel.id.match(/-rails-([01])-/)[1]);
      let nearest=Infinity;
      for(let i=side;i+2<grid.length;i+=2) {
        const a=grid[i],b=grid[i+2],dx=b[0]-a[0],dz=b[2]-a[2];
        const t=Math.max(0,Math.min(1,((m[0]-a[0])*dx+(m[2]-a[2])*dz)/(dx*dx+dz*dz)));
        nearest=Math.min(nearest,Math.hypot(...a.map((v,j)=>m[j]-v-(b[j]-v)*t)));
      }
      assert.ok(nearest<.27 && nearest>.23,"panel foot inside true graded shoulder");
      for(const i of [side,grid.length-2+side])assert.ok(Math.hypot(m[0]-grid[i][0],m[2]-grid[i][2])>9.9);
    }
  }
});

test("junctions have opposing timed heads, and the industrial feed stays above its sidewalk",()=>{
  for(const prefix of ["freight-","orchard-signals-","assembly-signals-"]) {
    const heads=objects.filter(o=>o.piece==="downtown-signal-head" && o.id.startsWith(prefix));
    assert.equal(heads.length,4);
    for(const seconds of [1,23,27,31]) {
      const phase=heads.map(h=>signalIndication(signalApproach(h.yaw),seconds));
      assert.equal(phase.filter(s=>s==="green").length,seconds===1 || seconds===31?2:0);
    }
  }
  const poles=objects.filter(o=>o.piece==="utility-pole"), wires=objects.filter(o=>o.piece==="utility-wires");
  assert.equal(poles.length,12);assert.equal(wires.length,poles.length-1);
  for(const pole of poles)assert.ok(pole.position[2]>-74+.2 && pole.position[2]<-69-.2,"Railway sidewalk");
  for(const wire of wires)assert.ok(!wire.solid && wire.position[1]>8.8 && wire.parts.every(p=>p.solid===false));
});
