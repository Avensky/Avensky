import assert from "node:assert/strict";
import test from "node:test";
import { Line3, Vector3 } from "three";
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import cycle from "../../avenlab-server/src/world/palmCycle.json" with { type: "json" };
import north from "../../avenlab-server/src/world/palmNorth.json" with { type: "json" };
import seats from "../../avenlab-server/src/world/palmSeats.json" with { type: "json" };
import { samplePalm } from "../src/world/palmAvenue.ts";
import { elevation, palmNorthGarden } from "../src/world/palmNorthGarden.ts";
import { plantPlacements } from "../src/world/palmPlacements.ts";

const span=[...crossing.flyover.map(([x,y,z,w])=>[x,y,z,0,w]),...north.span.slice(1)];
const slip=[...crossing.low.map(([x,y,z,w])=>[x,y,z-w]),
  ...crossing.lowJoin.slice(1).map(([x,y,z,dx,dz])=>[x-dx,y,z-dz])];
// A crown is circular in plan. Test the closest point on each segment,
// since a simple offset in Z is too small at the two bends in the path.
function outline(points) {
  return points.slice(1).map(([x,,z],i)=>new Line3(
    new Vector3(points[i][0],0,points[i][2]),new Vector3(x,0,z)));
}
const trail=[-1,1].flatMap(side=>outline(cycle.route.map(([x,y,z])=>[x,y,z+side*samplePalm(cycle.widths,x)[1]])));
const rail=outline(span.map(([x,y,z,dx,dz])=>[x+dx,y,z+dz]));
const shoulder=outline(slip);
function distance(x,z,edges) {
  const root=new Vector3(x,0,z), nearest=new Vector3();
  return Math.min(...edges.map(edge=>root.distanceTo(edge.closestPointToPoint(root,true,nearest))));
}

test("Both cycle trail banks carry planted beds clear of the path and I-5 North flyover", t => {
  const layers = palmNorthGarden();
  t.after(() => layers.forEach(({geometry}) => geometry.dispose()));

  // Preserve the native soil diagonal. A bilinear interpolation can put a
  // root above or below the actual bank where the approach changes grade.
  const soil = [];
  for (let i = 1; i < north.grid.length; i++) {
    const a = north.grid[i-1], b = north.grid[i];
    for (let j = 1; j < a.length; j++) {
      soil.push([a[j-1],a[j],b[j]], [a[j-1],b[j],b[j-1]]);
    }
  }

  const banks = [[],[]];
  const strip=[];
  for (const plant of plantPlacements(layers)) {
    const {kind,x,y,z,radius,height} = plant;
    if (x<north.grid[0][0][0] || x>cycle.rejoin[1]) continue;
    const offset = z - samplePalm(cycle.route,x)[2];
    const label = kind+" at "+[x,y,z];
    assert.ok(Math.abs(elevation(soil,x,z)-y) < .001, "unseated "+label);
    assert.ok(Math.abs(offset) > samplePalm(cycle.widths,x)[1] && radius > 0 && height > 0, "invalid root or crown "+label);
    assert.ok(distance(x,z,trail)>=radius, "trail intrusion by "+label);
    for(const [u,v,r] of crossing.approachPiers)
      assert.ok(Math.hypot(x-u,z-v)>=radius+1.32*r,"pier overlap by "+label);
    if(x>=6945 && x<6979 && z<samplePalm(north.hill,x)[1]+6) strip.push(kind);
    if (x < cycle.crossing[1] || x >= cycle.rejoin[0] || !["bush","flower","agave"].includes(kind) || Math.abs(offset)>7) continue;
    const soffit = Math.min(...[x-radius,x+radius].map(u=>samplePalm(span,u)[1]))-seats.depth;
    assert.ok(y+height+.15 <= soffit, "insufficient soffit clearance for "+label);
    banks[offset < 0 ? 0 : 1].push(kind);
  }
  for(const [kind,minimum] of [["palm",4],["flower",8],["agave",8]])
    assert.ok(strip.filter(k=>k===kind).length>=minimum,"missing relocated "+kind);
  for (const [i,kinds] of banks.entries()) {
    const bank = i === 0 ? "north" : "south";
    assert.ok(kinds.filter(k => k === "flower" || k === "bush").length >= 10, "sparse "+bank+" bank");
    for (const kind of ["bush","flower","agave"]) {
      assert.ok(kinds.includes(kind), "missing "+kind+" on the "+bank+" bank");
    }
  }
});

test("The large green mounds beside the return lane are replaceable shrubs rooted in its bank", t => {
  const layers = palmNorthGarden();
  t.after(() => layers.forEach(({geometry}) => geometry.dispose()));
  const shrubs = plantPlacements(layers).filter(p => p.kind === "bush" && Math.abs(p.height-2.05)<.001 && p.z < 14402.0);
  assert.ok(shrubs.length >= 10);
  for (const p of shrubs) {
    assert.ok(Math.abs(elevation(north.banks,p.x,p.z)-p.y)<.001);
    assert.ok(p.x-p.radius>samplePalm(north.upper,p.z)[2]+2);
  }
});

test("Palm crowns on the downhill bend stay between the flyover and the southbound lane",t=>{
  const layers=palmNorthGarden();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const soil=[];
  for(let i=1;i<north.grid.length;i++) {
    const a=north.grid[i-1],b=north.grid[i];
    for(let k=1;k<a.length;k++) soil.push([a[k-1],a[k],b[k]],[a[k-1],b[k],b[k-1]]);
  }
  const row=plantPlacements(layers).filter(p=>p.kind==="palm" && p.x>=6898 && p.x<=6969 && p.z>14694);
  assert.equal(row.length,11);
  for(const {x,y,z,radius} of row) {
    assert.ok(Math.abs(elevation(soil,x,z)-y)<.001);
    assert.ok(z>samplePalm(span,x)[2] && distance(x,z,rail)>radius+.324,"flyover at "+x);
    assert.ok(z<samplePalm(slip,x)[2] && distance(x,z,shoulder)>radius,"slip at "+x);
    assert.ok(z<samplePalm(cycle.route,x)[2] && distance(x,z,trail)>radius,"trail at "+x);
  }
});
