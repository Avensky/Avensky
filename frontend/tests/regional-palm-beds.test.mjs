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

  // The curved pavement widens in Z. Check both edges in plan view along
  // the bend, including the segments ahead of and behind each crown.
  const edges = [];
  for (const side of [-1,1]) {
    const points = cycle.route.map(([x,,z]) => new Vector3(x,0,z+side*samplePalm(cycle.widths,x)[1]));
    for (let i = 1; i < points.length; i++) edges.push(new Line3(points[i-1],points[i]));
  }
  const banks = [[],[]], closest = new Vector3();
  for (const plant of plantPlacements(layers)) {
    const {kind,x,y,z,radius,height} = plant;
    if (x < cycle.crossing[1] || x >= cycle.rejoin[0] || !["bush","flower","agave"].includes(kind)) continue;
    const offset = z - samplePalm(cycle.route,x)[2];
    if (Math.abs(offset) > 7) continue;
    const label = kind+" at "+[x,y,z];
    assert.ok(Math.abs(elevation(soil,x,z)-y) < .001, "unseated "+label);
    assert.ok(Math.abs(offset) > samplePalm(cycle.widths,x)[1] && radius > 0 && height > 0, "invalid root or crown "+label);
    const root = new Vector3(x,0,z);
    for (const edge of edges) {
      edge.closestPointToPoint(root,true,closest);
      assert.ok(root.distanceTo(closest) >= radius, "trail intrusion by "+label);
    }
    // The soffit rises eastward across these beds. Its western height
    // bounds the entire crown, including plants partly under the fascia.
    const soffit = samplePalm(crossing.flyover,x-radius)[1] - seats.depth;
    assert.ok(y+height+.15 <= soffit, "insufficient soffit clearance for "+label);
    assert.ok(Math.hypot(x-6900,z-14688.32) >= radius+.98*1.32, "pier overlap by "+label);
    banks[offset < 0 ? 0 : 1].push(kind);
  }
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
  const slip=[...crossing.low.map(([x,y,z,w])=>[x,y,z-w]),
    ...crossing.lowJoin.slice(1).map(([x,y,z,dx,dz])=>[x-dx,y,z-dz])];
  const soil=[];
  for(let i=1;i<north.grid.length;i++) {
    const a=north.grid[i-1],b=north.grid[i];
    for(let k=1;k<a.length;k++) soil.push([a[k-1],a[k],b[k]],[a[k-1],b[k],b[k-1]]);
  }
  const row=plantPlacements(layers).filter(p=>p.kind==="palm" && p.x>=6898 && p.x<=6969 && p.z>14694);
  assert.equal(row.length,11);
  for(const {x,y,z,radius} of row) {
    assert.ok(Math.abs(elevation(soil,x,z)-y)<.001);
    const [,,center,half]=samplePalm(crossing.flyover,x+radius);
    assert.ok(z-radius>center+half+.324,"flyover at "+x);
    assert.ok(z+radius<samplePalm(slip,x-radius)[2],"slip at "+x);
    assert.ok(z-radius>samplePalm(cycle.route,x-radius)[2]+samplePalm(cycle.widths,x-radius)[1],"trail at "+x);
  }
});
