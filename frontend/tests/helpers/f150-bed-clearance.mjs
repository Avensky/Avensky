import assert from "node:assert/strict";
import { Vector3 } from "three";

// Both cab lengths use metres and +Z forward. This is a sampled upper
// surface audit, not a continuous collision or dynamic camber simulation.
const close = (a, b, tolerance = .003) => Math.abs(a - b) <= tolerance;
function triangles(mesh) {
  const p = mesh.geometry.attributes.position;
  const index = mesh.geometry.index;
  assert.ok(index && index.count % 3 === 0, "F-150 requires indexed triangles");
  const v = Array.from({length:p.count}, (_, i) => {
    const point = new Vector3().fromBufferAttribute(p, i);
    return point.applyMatrix4(mesh.matrixWorld).toArray();
  });
  const f = Array.from({length:index.count / 3}, (_, i) =>
    [index.getX(i*3), index.getX(i*3+1), index.getX(i*3+2)]);
  return {v, f};
}
// Measure the upper surface one triangle at a time instead of keeping
// an extra copy of the entire truck and every tire width for each kit state.
function* surfaces(mesh, width = 1) {
  const {index, attributes:{position}} = mesh.geometry;
  const point = new Vector3(), tri = [[],[],[]];
  const count = index ? index.count : position.count;
  for (let i=0; i<count; i+=3) {
    for (let j=0; j<3; j++) {
      point.fromBufferAttribute(position, index ? index.getX(i+j) : i+j);
      point.x *= width;
      point.applyMatrix4(mesh.matrixWorld).toArray(tri[j]);
    }
    yield tri;
  }
}
function components({v, f}) {
  const parent = v.map((_, i) => i);
  const root = i => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  };
  const join = (a, b) => { parent[root(a)] = root(b); };
  const welded = new Map();
  for (let i=0; i<v.length; i++) {
    const key = v[i].map(x => Math.round(x*1e5)).join(",");
    if (welded.has(key)) join(i, welded.get(key)); else welded.set(key, i);
  }
  for (const [a,b,c] of f) { join(a,b); join(a,c); }
  const groups = new Map();
  for (const face of f) {
    const key = root(face[0]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(face.map(i=>v[i]));
  }
  return [...groups.values()];
}
function bounds(tris) {
  const lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
  for (const tri of tris) for (const p of tri) for (let k=0;k<3;k++) {
    lo[k]=Math.min(lo[k],p[k]); hi[k]=Math.max(hi[k],p[k]);
  }
  return {lo,hi};
}
const grid = (start, end, step=.005) =>
  Array.from({length:Math.floor((end-start)/step+1e-8)+1},(_,i)=>start+i*step);
// Max Y at each X/Z sample; degenerate triangles have no projected area.
function topEnvelope(tris, xs, zs, out = new Float64Array(xs.length*zs.length).fill(-Infinity)) {
  const dx=xs[1]-xs[0], dz=zs[1]-zs[0];
  for (const [a,b,c] of tris) {
    const bx=b[0]-a[0], bz=b[2]-a[2], cx=c[0]-a[0], cz=c[2]-a[2];
    const den=bx*cz-bz*cx;
    if (Math.abs(den)<1e-10) continue;
    const i0=Math.max(0,Math.ceil((Math.min(a[0],b[0],c[0])-xs[0]-1e-7)/dx));
    const i1=Math.min(xs.length-1,Math.floor((Math.max(a[0],b[0],c[0])-xs[0]+1e-7)/dx));
    const j0=Math.max(0,Math.ceil((Math.min(a[2],b[2],c[2])-zs[0]-1e-7)/dz));
    const j1=Math.min(zs.length-1,Math.floor((Math.max(a[2],b[2],c[2])-zs[0]+1e-7)/dz));
    for (let i=i0;i<=i1;i++) for (let j=j0;j<=j1;j++) {
      const x=xs[i]-a[0], z=zs[j]-a[2];
      const u=(x*cz-z*cx)/den, v=(bx*z-bz*x)/den;
      if(u < -1e-5 || v < -1e-5 || u+v > 1+1e-5) continue;
      const k=i*zs.length+j;
      out[k]=Math.max(out[k],a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]));
    }
  }
  return out;
}

export function auditF150Bed(scene, {crew = false} = {}) {
  // Both exports retain the same liner. The crew cab shifts the bed 390 mm
  // rearward, with the axle registered separately from the body panels.
  const offset = crew ? -.39 : 0;
  const axle = crew ? -1.726905 : -1.337;
  scene.updateMatrixWorld(true);
  const body = scene.getObjectByName(crew ? "F150_Crew_Cab" : "F150_Single_Cab");
  const graphite = body?.getObjectByName("F150_Graphite");
  const carbon = body?.getObjectByName("F150_Carbon");
  assert.ok(body?.visible && graphite?.isMesh && graphite.visible && carbon?.isMesh,"F-150 bed mesh identity changed");
  const graphGroups = components(triangles(graphite));
  // The obsolete extra arches and flat closeouts each span the same rear
  // axle envelope. Check bounds, not component labels or triangle counts.
  for (const group of [...graphGroups,...components(triangles(carbon))]) {
    const {lo,hi}=bounds(group);
    const inner=Math.min(Math.abs(lo[0]),Math.abs(hi[0]));
    const outer=Math.max(Math.abs(lo[0]),Math.abs(hi[0]));
    const duplicate = lo[0]*hi[0]>0 && close(inner,.48) &&
      (close(outer,.916)||close(outer,.48)) &&
      close(lo[2],axle-.563361)&&close(hi[2],axle+.563361)&&
      close(lo[1],.381,.005)&&close(hi[1],1.095,.015);
    assert.ok(!duplicate,"F-150 duplicate rear arch or closeout");
  }
  const liners=graphGroups.filter(g=>{
    const {lo,hi}=bounds(g);
    return close(lo[0],-.83332)&&close(hi[0],.843289)&&
      close(lo[2],offset-2.378808)&&close(hi[2],offset-.648513)&&close(lo[1],.825995);
  });
  assert.equal(liners.length,1,"F-150 must retain one connected stock bed liner");
  const liner=liners[0];
  const xs=grid(-.47,.47), zs=grid(offset-2.25,offset-.74);
  const floor=topEnvelope(liner,xs,zs);
  const top=new Float64Array(floor.length).fill(-Infinity);
  // Include the mounted patrol group when checking for new cargo obstructions.
  body.traverseVisible(m=>{
    if(m.isMesh) topEnvelope(surfaces(m),xs,zs,top);
  });
  let floorSamples=0, maxProtrusion=0;
  for(let i=0;i<floor.length;i++) {
    if(!Number.isFinite(floor[i])) continue;
    floorSamples++;
    maxProtrusion=Math.max(maxProtrusion,top[i]-floor[i]);
  }
  assert.ok(floorSamples>=floor.length*.98,"F-150 cargo floor is discontinuous");
  assert.ok(maxProtrusion<=.015,"F-150 hardware protrudes above the ribbed cargo floor");
  const cases=[];
  for(const [side,sign] of [["Left",1],["Right",-1]]) {
    const tire=scene.getObjectByName("Rubber_Rear_"+side);
    assert.ok(tire?.isMesh,"F-150 rear tire missing");
    const hub=new Vector3().setFromMatrixPosition(tire.matrixWorld);
    assert.ok(close(hub.x,sign*.91)&&close(hub.y,.428)&&close(hub.z,axle),"F-150 rear hub moved");
    const xGrid=sign>0?grid(.700,.855):grid(-.855,-.700);
    const zGrid=grid(offset-1.765,offset-.910);
    const bed=topEnvelope(liner,xGrid,zGrid);
    for(const width of [.9,1,1.1]) {
      const rubber=topEnvelope(surfaces(tire,width),xGrid,zGrid);
      let overlap=0, gap=Infinity;
      for(let i=0;i<bed.length;i++) if(Number.isFinite(bed[i])&&Number.isFinite(rubber[i])) {
        overlap++; gap=Math.min(gap,bed[i]-rubber[i]);
      }
      assert.ok(overlap>100,"F-150 bed/tire sample overlap missing");
      for(const compression of crew ? [-.125,0,.12,.155] : [0,.12,.24,.26]) {
        const clearance=gap-compression;
        // The short cab has 99 mm left at +260 mm. The crew's reduced
        // driving mesh retains 200 mm at its +155 mm compression limit.
        assert.ok(clearance>=(crew ? .19 : .09),"F-150 rear upper-liner travel clearance regressed");
        cases.push({side,width,compression,clearance,overlap});
      }
    }
  }
  return {floorSamples,maxProtrusion,cases};
}
