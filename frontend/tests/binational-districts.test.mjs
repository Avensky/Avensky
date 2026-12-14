import test from "node:test";
import assert from "node:assert/strict";
import { districtObjects, districtRoads, imperialBeachPier } from "../src/worldBuilder/generation/binationalDistricts.ts";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { modelAsset, modelSolid } from "../src/worldBuilder/models/modelCatalog.ts";
import { emptyLayout, parseLayout, partTransform } from "../src/worldBuilder/document/layoutDocument.ts";
import { authoredSurfaceHeight } from "../src/worldBuilder/generation/authoredSurfaceHeight.ts";
import { drivingCorridors } from "../src/navigation/lanes/drivingLanes.ts";

const region = binationalRoads(), local = districtRoads();
const streets = [...region.paths, ...local];
const built = districtObjects([], streets);
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-6, a+" differs from "+b);
const vertices = road => [road.points[0], road.points.at(-1)];
const same = (p,q) => Math.hypot(...p.map((v,i)=>v-q[i])) < 1e-6;

test("Downtown, Hillcrest, Imperial Beach and Centro local streets meet actual highway and boulevard sockets at grade", () => {
  for (const id of ["bin-downtown-feeder", "bin-hillcrest-approach", "bin-ib-palm", "bin-centro-frontage"]) {
    const road = local.find(r=>r.id===id);
    assert.ok(region.paths.some(r=>vertices(r).some(p=>vertices(road).some(q=>same(p,q)))),id);
  }
  // Travel the authored road endpoints, including local-to-local turns, from the four outside sockets.
  const reached = local.filter(r => region.paths.some(s => vertices(s).some(p=>vertices(r).some(q=>same(p,q)))));
  for (const next of reached) {
    for (const other of local) if (!reached.includes(other) && vertices(next).some(p=>vertices(other).some(q=>same(p,q)))) reached.push(other);
  }
  assert.equal(reached.length,local.length);
  for (const r of local) for(let i=1;i<r.points.length;i++){
    const slab=built.find(o=>o.id===r.id+"-"+(i-1));
    assert.equal(drivingCorridors(slab).length,1,slab.id);
    const a=r.points[i-1], b=r.points[i], mid=a.map((v,j)=>(v+b[j])/2);
    if(slab.parts[1]?.solid===true){
      // A one-sided level landing moves the midpoint of the climbing section.
      const {position,size}=partTransform(slab,slab.parts[0]);
      near(authoredSurfaceHeight([slab],position[0],position[2]),position[1]+size[1]/2);
      for(const p of [a,b])near(authoredSurfaceHeight([slab],p[0],p[2]),p[1]);
    }else near(authoredSurfaceHeight([slab],mid[0],mid[2]),mid[1]);
  }
});

test("the four blocks carry sidewalks and traffic signals, and their parcels resolve to the existing city assets", () => {
  assert.equal(local.filter(r=>r.id.startsWith("bin-horton-")).length,12);
  const walks=built.filter(o=>o.piece==="sidewalk"&&o.id.includes("-walk-"));
  assert.equal(walks.filter(o=>o.id.startsWith("bin-horton-")).length,24);
  assert.equal(walks.length,28);
  const junctions=built.filter(o=>/^bin-horton-(return|back|bike)-/.test(o.id));
  assert.equal(junctions.length,17);
  assert.equal(built.filter(o=>o.piece==="parking-bay").length,20);
  assert.equal(built.filter(o=>o.piece==="downtown-signal-head").length,14);
  assert.equal(built.filter(o=>o.id.startsWith("bin-horton-shop-")&&o.model).length,24);
  for (const id of ["sd-barrio-logan", "sd-hillcrest", "sd-north-park", "sd-otay-mesa", "zona-rio", "zona-centro", "sd-imperial-beach"]) {
    assert.ok(built.some(o=>o.id.startsWith("bin-"+id+"-front-")&&o.model),id);
  }
  assert.ok(!built.some(o=>o.id.includes("penasquitos-canyon")));
  const shapes = built.reduce((sum,o)=>sum+o.parts.length+(o.model?modelAsset(o.model.asset).colliders.filter(c=>modelSolid(c.role,o.model)).length:0),0);
  assert.ok(shapes<1200);
  // Keep the original parcel budget separate from curb parking and the four junctions.
  assert.ok(built.filter(o=>!junctions.includes(o) && o.piece!=="parking-bay" && !(o.piece==="sidewalk"&&!o.id.startsWith("bin-horton-"))).length<230);
  assert.equal(parseLayout({...emptyLayout("coastal_drive"),objects:built}).objects.length,built.length);
});

test("Imperial Beach pier extends west from its public street and keeps a walkable floor above its supports", () => {
  const pier=built.find(o=>o.id==="bin-ib-wood-pier");
  const [x,y,z]=local.find(r=>r.id==="bin-ib-seacoast").points.at(-1);
  near(pier.size[0],1491*.3048/8);
  near(pier.position[0]+pier.size[0]/2,x);
  near(pier.position[2],z);
  assert.equal(pier.size[0],imperialBeachPier.length);
  assert.ok(built.filter(o=>o.id.startsWith("bin-ib-piles-")).length>=6);
  for(const t of [.05,.5,.95]) near(authoredSurfaceHeight([pier],x-t*pier.size[0],z),y+.06);
});
